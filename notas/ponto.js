// ============================================================
// PONTO (ponto eletrônico), Fase 1
// Carregado DEPOIS do notas.js (script comum, sem type="module").
// Usa o que já existe lá: $, sb, mostrarMsg, criarBotao, hojeISO,
// somarDias, somarMeses, formatarData, rotuloDia, horaAgora.
// Todos os totais vêm do banco (ponto_dias e ponto_total).
// ============================================================
const PONTO_TIPOS = {
    abono: "Abono",
    atestado: "Atestado",
    folga: "Folga",
    feriado: "Feriado",
    hora_extra_paga: "Hora extra paga (P)"
}

let pontoEmpregos = []
let pontoEmpregoId = null
let pontoDia = hojeISO()
let pontoBatidas = [] // batidas do dia escolhido, de hoje e de ontem
let pontoToken = 0
let pontoBatidaEditando = null
let pontoCicloSel = "" // dia selecionado no calendário do ciclo
let pontoCicloDados = null // { per, porDia, valoresPorDia }
let pontoLimpezaFeita = new Set() // empregos já limpos nesta abertura do app

function pad2(n) { return String(n).padStart(2, "0") }

// minutos -> "09:00" (ou "+01:30" / "-00:20" com sinal)
function pontoHora(min, comSinal) {
    const a = Math.abs(min)
    const t = pad2(Math.floor(a / 60)) + ":" + pad2(a % 60)
    if (!comSinal) return t
    return min < 0 ? "-" + t : (min > 0 ? "+" + t : t)
}

// "09:00" -> 540 ; vazio -> 0 ; inválido -> null
function pontoMinutos(txt) {
    if (!txt) return 0
    const m = /^(\d{1,2}):(\d{2})$/.exec(txt)
    if (!m) return null
    const v = Number(m[1]) * 60 + Number(m[2])
    return v > 1440 ? null : v
}

function pontoMarcarSaldo(el, min) {
    el.classList.toggle("saldo-neg", min < 0)
    el.classList.toggle("saldo-pos", min > 0)
}

function pontoRotuloCurto(iso) {
    const [a, m, d] = iso.split("-").map(Number)
    const s = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")
    return pad2(d) + "/" + pad2(m) + " · " + s
}

// Ciclo que contém a data "ref". f = dia em que o ciclo começa (1 = mês cheio; 16 = de 16 a 15).
function pontoPeriodo(f, ref) {
    const mes = ref.slice(0, 7) + "-01"
    const d = Number(ref.slice(8, 10))
    if (f === 1) return { ini: mes, fim: somarDias(somarMeses(mes, 1), -1) }
    const mesIniCiclo = d >= f ? mes : somarMeses(mes, -1)
    const ini = mesIniCiclo.slice(0, 7) + "-" + pad2(f)
    const prox = somarMeses(mesIniCiclo, 1).slice(0, 7) + "-" + pad2(f)
    return { ini, fim: somarDias(prox, -1) }
}

function pontoTs(b) {
    const [a, m, d] = b.dia.split("-").map(Number)
    const [h, mi] = b.hora.split(":").map(Number)
    return new Date(a, m - 1, d + (b.dia_seguinte ? 1 : 0), h, mi, 0).getTime()
}

// Decide onde a próxima batida vai. Se ontem ficou uma entrada aberta (número
// ímpar de batidas) e a última foi há menos de 16 h, a batida continua o turno
// de ontem, marcada como "dia seguinte". Isso cobre turno que passa da meia-noite.
function pontoAlvo(bat) {
    const hoje = hojeISO()
    const ontem = somarDias(hoje, -1)
    const deHoje = bat.filter(b => b.dia === hoje)
    const deOntem = bat.filter(b => b.dia === ontem)
    if (!deHoje.length && deOntem.length % 2 === 1) {
        const ultima = Math.max(...deOntem.map(pontoTs))
        if (Date.now() - ultima < 16 * 3600 * 1000) return { dia: ontem, seguinte: true, n: deOntem.length }
    }
    return { dia: hoje, seguinte: false, n: deHoje.length }
}

function limparPonto() {
    pontoToken++
    pontoEmpregos = []
    pontoEmpregoId = null
    pontoDia = hojeISO()
    pontoBatidas = []
    $("ponto-emprego").innerHTML = ""
    $("ponto-batidas").innerHTML = ""
    $("ponto-ocorrencias").innerHTML = ""
    $("ponto-cal-grade").innerHTML = ""
    $("ponto-dia-detalhe").innerHTML = ""
    pontoCicloDados = null
    pontoCicloSel = ""
    pontoLimpezaFeita.clear()
    pontoCicloOffset = 0
    $("ponto-folha").innerHTML = ""
    $("ponto-extrato-ciclo").innerHTML = ""
    $("ponto-dinheiro-corpo").innerHTML = ""
    $("ponto-valores-tabela").innerHTML = ""
    pontoMostrarAba("dia")
    $("ponto-conteudo").style.display = "none"
    $("ponto-vazio").style.display = "none"
    mostrarMsg($("ponto-msg"), "")
}

function renderPontoEmpregos() {
    const sel = $("ponto-emprego")
    sel.innerHTML = ""
    pontoEmpregos.forEach(e => {
        const op = document.createElement("option")
        op.value = e.id
        op.textContent = e.nome
        sel.appendChild(op)
    })
    if (pontoEmpregoId) sel.value = pontoEmpregoId
    sel.style.display = pontoEmpregos.length ? "" : "none"
    $("ponto-editar-emprego").style.display = pontoEmpregos.length ? "" : "none"
    pontoPreencherCiclos()
}

async function carregarPonto() {
    const token = ++pontoToken
    mostrarMsg($("ponto-msg"), "")

    const re = await sb.from("ponto_empregos").select("id, nome, fechamento_dia, salario_centavos, divisor_horas, adicional_util_pct, adicional_sabado_pct, adicional_domingo_pct, adicional_feriado_pct").order("created_at")
    if (token !== pontoToken) return
    if (re.error) { mostrarMsg($("ponto-msg"), "Não foi possível carregar seus empregos.", "erro"); return }

    pontoEmpregos = re.data || []
    if (!pontoEmpregos.some(e => e.id === pontoEmpregoId)) {
        pontoEmpregoId = pontoEmpregos.length ? pontoEmpregos[0].id : null
    }
    renderPontoEmpregos()

    const vazio = !pontoEmpregoId
    $("ponto-vazio").style.display = vazio ? "" : "none"
    $("ponto-conteudo").style.display = vazio ? "none" : ""
    if (vazio) return

    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    // limpeza automática: uma vez por abertura do app, mantém o ciclo atual e os 2 últimos completos
    if (!pontoLimpezaFeita.has(emp.id)) {
        pontoLimpezaFeita.add(emp.id)
        await sb.rpc("ponto_limpar_antigos", { p_emprego: emp.id })
        if (token !== pontoToken) return
    }
    const hoje = hojeISO()
    const ontem = somarDias(hoje, -1)
    const per = pontoPeriodo(emp.fechamento_dia, hoje)
    if (pontoDia < per.ini || pontoDia > hoje) pontoDia = hoje
    const dias = [...new Set([pontoDia, hoje, ontem])]

    const [rd, rt, rb, ro, rv, rr] = await Promise.all([
        sb.rpc("ponto_dias", { p_emprego: emp.id, p_inicio: per.ini, p_fim: hoje }),
        sb.rpc("ponto_total", { p_emprego: emp.id, p_inicio: per.ini, p_fim: hoje }),
        sb.from("ponto_batidas").select("id, dia, hora, dia_seguinte")
            .eq("emprego_id", emp.id).in("dia", dias)
            .order("dia").order("dia_seguinte").order("hora"),
        sb.from("ponto_ocorrencias").select("id, tipo, observacao, adicional_pct")
            .eq("emprego_id", emp.id).eq("dia", pontoDia).order("created_at"),
        sb.rpc("ponto_valores", { p_emprego: emp.id, p_inicio: per.ini, p_fim: hoje }),
        sb.rpc("ponto_extras_resumo", { p_emprego: emp.id, p_inicio: per.ini, p_fim: hoje })
    ])
    if (token !== pontoToken) return
    if (rd.error || rt.error || rb.error || ro.error || rv.error || rr.error) {
        mostrarMsg($("ponto-msg"), "Não foi possível carregar o ponto.", "erro")
        return
    }

    pontoBatidas = rb.data || []
    const linhas = rd.data || []
    const tot = (rt.data && rt.data[0]) || { previsto_min: 0, trabalhado_min: 0, saldo_banco_min: 0 }

    // ciclo (os anteriores vêm de pontoCarregarCicloAntigo)
    if (pontoCicloOffset === 0) {
        $("ponto-ciclo-rotulo").textContent = "Ciclo de " + formatarData(per.ini).slice(0, 5)
            + " a " + formatarData(per.fim).slice(0, 5) + " (contado até hoje)"
        $("ponto-c-previsto").textContent = pontoHora(tot.previsto_min)
        $("ponto-c-trab").textContent = pontoHora(tot.trabalhado_min)
        $("ponto-c-saldo").textContent = pontoHora(tot.saldo_banco_min, true)
        pontoMarcarSaldo($("ponto-c-saldo"), tot.saldo_banco_min)
    }

    // botão de bater
    const alvo = pontoAlvo(pontoBatidas)
    $("ponto-bater").textContent = "Bater ponto · " + (alvo.n % 2 === 0 ? "Entrada" : "Saída")
        + (alvo.seguinte ? " (turno de ontem)" : "")
    $("ponto-bater").classList.toggle("saindo", alvo.n % 2 === 1)

    // dia escolhido
    $("ponto-dia-rotulo").textContent = rotuloDia(pontoDia)
    $("ponto-hoje").style.display = pontoDia === hoje ? "none" : ""
    const dl = linhas.find(l => l.dia === pontoDia)
    const prev = dl ? dl.previsto_min : 0
    const trab = dl ? dl.trabalhado_min : 0
    const saldo = dl ? dl.saldo_min : 0
    $("ponto-d-previsto").textContent = pontoHora(prev)
    $("ponto-d-trab").textContent = pontoHora(trab)
    $("ponto-d-saldo").textContent = pontoHora(saldo, true) + (dl && dl.paga ? " (P)" : "")
    pontoMarcarSaldo($("ponto-d-saldo"), saldo)

    renderPontoBatidas()
    renderPontoOcorrencias(ro.data || [])
    if (pontoCicloOffset === 0) renderPontoDias(linhas, rv.data || [], per)
    renderPontoDinheiro(emp, rr.data || [])
    pontoAtualizarNavCiclo(emp)
    if (pontoCicloOffset !== 0) pontoCarregarCicloAntigo()
}

function renderPontoBatidas() {
    const lista = $("ponto-batidas")
    lista.innerHTML = ""
    const doDia = pontoBatidas.filter(b => b.dia === pontoDia)

    if (!doDia.length) {
        const p = document.createElement("p")
        p.className = "sub"
        p.textContent = "Nenhuma batida neste dia."
        lista.appendChild(p)
        return
    }

    const SETA = '<svg class="bat-seta" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'

    const chip = (b, tipo) => {
        const hora = b.hora.slice(0, 5)
        const c = document.createElement("span")
        c.className = "bat-chip " + tipo

        const h = document.createElement("button")
        h.type = "button"
        h.className = "bat-hora"
        h.textContent = hora + (b.dia_seguinte ? " +1" : "")
        h.setAttribute("aria-label", (tipo === "ent" ? "Editar entrada das " : "Editar saída das ") + hora)
        h.addEventListener("click", () => abrirModalBatida(b))
        c.appendChild(h)

        const x = document.createElement("button")
        x.type = "button"
        x.className = "bat-x"
        x.textContent = "×"
        x.setAttribute("aria-label", "Apagar a batida das " + hora)
        x.addEventListener("click", async () => {
            const { error } = await sb.from("ponto_batidas").delete().eq("id", b.id)
            if (error) { mostrarMsg($("ponto-msg"), "Não foi possível apagar a batida.", "erro"); return }
            await carregarPonto()
            uiDesfazer("Batida apagada", "ponto_batidas",
                { emprego_id: pontoEmpregoId, dia: b.dia, hora: b.hora, dia_seguinte: b.dia_seguinte },
                carregarPonto)
        })
        c.appendChild(x)
        return c
    }

    for (let i = 0; i < doDia.length; i += 2) {
        const ent = doDia[i]
        const sai = doDia[i + 1]

        const par = document.createElement("div")
        par.className = "bat-par"
        par.appendChild(chip(ent, "ent"))

        const seta = document.createElement("span")
        seta.innerHTML = SETA
        par.appendChild(seta.firstChild)

        const info = document.createElement("span")
        info.className = "bat-dur"
        if (sai) {
            par.appendChild(chip(sai, "sai"))
            // só visual: o total do dia continua vindo do banco
            const min = Math.round((pontoTs(sai) - pontoTs(ent)) / 60000)
            info.textContent = min >= 0 ? pontoHora(min) : "conferir"
        } else if (pontoDia === hojeISO()) {
            info.classList.add("bat-vivo")
            info.textContent = "em andamento"
        } else {
            info.classList.add("bat-falta")
            info.textContent = "saída faltando"
        }
        par.appendChild(info)
        lista.appendChild(par)
    }
}

function renderPontoOcorrencias(lista) {
    const box = $("ponto-ocorrencias")
    box.innerHTML = ""
    lista.forEach(o => {
        const item = document.createElement("div")
        item.className = "lanc-item"

        const rot = document.createElement("strong")
        rot.className = "oc-rot"
        if (typeof uiIconeOcorrencia === "function") rot.appendChild(uiIconeOcorrencia(o.tipo))
        rot.appendChild(document.createTextNode((PONTO_TIPOS[o.tipo] || o.tipo)
            + (o.tipo === "hora_extra_paga" ? " · " + (o.adicional_pct == null ? "adicional automático" : o.adicional_pct + "%") : "")))
        item.appendChild(rot)

        if (o.observacao) {
            const m = document.createElement("p")
            m.className = "meta"
            m.textContent = o.observacao
            item.appendChild(m)
        }

        item.appendChild(criarBotao("Apagar", async () => {
            const diaOc = pontoDia
            const { error } = await sb.from("ponto_ocorrencias").delete().eq("id", o.id)
            if (error) { mostrarMsg($("ponto-msg"), "Não foi possível apagar a ocorrência.", "erro"); return }
            await carregarPonto()
            uiDesfazer("Ocorrência apagada", "ponto_ocorrencias",
                { emprego_id: pontoEmpregoId, dia: diaOc, tipo: o.tipo, observacao: o.observacao, adicional_pct: o.adicional_pct },
                carregarPonto)
        }))
        box.appendChild(item)
    })
}

function renderPontoDias(linhas, valores, per) {
    const porDia = {}
    linhas.forEach(l => { porDia[l.dia] = l })
    const valoresPorDia = {}
    ;(valores || []).forEach(v => { valoresPorDia[v.dia] = v })
    pontoCicloDados = { per, porDia, valoresPorDia }

    const hoje = hojeISO()
    if (!pontoCicloSel || pontoCicloSel < per.ini || pontoCicloSel > per.fim || pontoCicloSel > hoje) {
        pontoCicloSel = (pontoDia >= per.ini && pontoDia <= per.fim) ? pontoDia : (per.fim > hoje ? hoje : per.fim)
    }
    renderPontoCalendario()
}

// Calendário do ciclo: do primeiro ao último dia da folha, em grade de domingo a sábado
function renderPontoCalendario() {
    const d = pontoCicloDados
    const grade = $("ponto-cal-grade")
    grade.innerHTML = ""
    if (!d) { $("ponto-dia-detalhe").innerHTML = ""; return }

    const hoje = hojeISO()
    const [a, m, dd] = d.per.ini.split("-").map(Number)
    const vazios = new Date(a, m - 1, dd).getDay() // 0 = domingo
    for (let i = 0; i < vazios; i++) grade.appendChild(document.createElement("span"))

    let iso = d.per.ini
    let primeiro = true
    while (iso <= d.per.fim) {
        const dia = iso
        const [ya, ym, yd] = dia.split("-").map(Number)
        const l = d.porDia[dia]

        let marca = ""
        if (dia <= hoje && l) {
            if (l.saldo_min < 0) marca = "marca neg"
            else if (l.batidas > 0 || l.saldo_min > 0) marca = "marca"
            else if (l.ocorrencias.length > 0) marca = "marca neu"
            else if (l.previsto_min === 0) marca = "folga"
        }

        const b = document.createElement("button")
        b.type = "button"
        b.textContent = String(yd)
        b.className = (dia === pontoCicloSel ? "sel " : "") + (dia === hoje ? "hoje " : "") + marca
        b.disabled = dia > hoje
        b.setAttribute("aria-label", rotuloDia(dia))

        if (primeiro || yd === 1) {
            const mes = document.createElement("small")
            mes.textContent = new Date(ya, ym - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")
            b.appendChild(mes)
        }
        primeiro = false

        b.addEventListener("click", () => { pontoCicloSel = dia; renderPontoCalendario() })
        grade.appendChild(b)
        iso = somarDias(iso, 1)
    }

    renderPontoDetalheCiclo()
}

// Cartão com o resumo do dia tocado no calendário
function renderPontoDetalheCiclo() {
    const box = $("ponto-dia-detalhe")
    box.innerHTML = ""
    const d = pontoCicloDados
    if (!d || !pontoCicloSel) return

    const dia = pontoCicloSel
    const l = d.porDia[dia] || { previsto_min: 0, trabalhado_min: 0, saldo_min: 0, paga: false, ocorrencias: [] }

    const item = document.createElement("div")
    item.className = "lanc-item"

    const topo = document.createElement("div")
    topo.className = "lanc-topo"
    const t = document.createElement("strong")
    t.textContent = pontoRotuloCurto(dia)
    topo.appendChild(t)
    const s = document.createElement("span")
    s.className = "lanc-valor " + (l.saldo_min < 0 ? "saida" : (l.saldo_min > 0 ? "entrada" : ""))
    s.textContent = pontoHora(l.saldo_min, true) + (l.paga ? " P" : "")
    topo.appendChild(s)
    item.appendChild(topo)

    const partes = ["Trabalhado " + pontoHora(l.trabalhado_min) + " de " + pontoHora(l.previsto_min)]
    l.ocorrencias.forEach(o => partes.push(PONTO_TIPOS[o] || o))
    const vd = d.valoresPorDia[dia]
    if (vd) partes.push("Extra " + formatarReais(Number(vd.valor_centavos)) + " (" + vd.adicional_pct + "%)")
    const m = document.createElement("p")
    m.className = "meta"
    m.textContent = partes.join(" · ")
    item.appendChild(m)

    if (pontoCicloOffset === 0) {
        item.appendChild(criarBotao("Abrir este dia", () => {
            pontoDia = dia
            pontoMostrarAba("dia")
            carregarPonto()
        }))
    }
    box.appendChild(item)
}

// ---------- Eventos da tela ----------
$("ponto-emprego").addEventListener("change", () => {
    pontoEmpregoId = $("ponto-emprego").value
    pontoDia = hojeISO()
    pontoCicloOffset = 0
    pontoCicloSel = ""
    carregarPonto()
})

$("ponto-hoje").addEventListener("click", () => {
    pontoDia = hojeISO()
    carregarPonto()
})

$("ponto-bater").addEventListener("click", async () => {
    if (!pontoEmpregoId) return
    const botao = $("ponto-bater")
    botao.disabled = true
    const alvo = pontoAlvo(pontoBatidas)
    const hora = horaAgora()
    const { error } = await sb.from("ponto_batidas").insert({
        emprego_id: pontoEmpregoId,
        dia: alvo.dia,
        hora,
        dia_seguinte: alvo.seguinte
    })
    botao.disabled = false

    if (error) {
        mostrarMsg($("ponto-msg"), error.message && error.message.includes("Limite")
            ? error.message : "Não foi possível registrar a batida.", "erro")
        return
    }
    if (navigator.vibrate) navigator.vibrate(15)
    pontoDia = hojeISO()
    await carregarPonto()
    mostrarMsg($("ponto-msg"), "Batida registrada às " + hora + ".", "ok")
    if (typeof uiBateu === "function") uiBateu()
})

$("ponto-nova-batida").addEventListener("click", () => abrirModalBatida(null))
$("ponto-nova-ocorrencia").addEventListener("click", abrirModalOcorrencia)
$("ponto-novo-emprego").addEventListener("click", abrirModalEmprego)

$("ponto-apagar-emprego").addEventListener("click", async () => {
    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    if (!emp) return
    if (!confirm("Apagar o emprego “" + emp.nome + "” com todas as batidas e ocorrências? Essa ação não pode ser desfeita.")) return
    const { error } = await sb.from("ponto_empregos").delete().eq("id", emp.id)
    if (error) { mostrarMsg($("ponto-msg"), "Não foi possível apagar o emprego.", "erro"); return }
    pontoEmpregoId = null
    await carregarPonto()
})

// Usada pelo botão flutuante (+)
function pontoFab() {
    if (!pontoEmpregoId) abrirModalEmprego()
    else abrirModalBatida(null)
}

// ---------- Modal: batida manual ----------
function abrirModalBatida(b) {
    if (!b) { abrirModalLote(); return } // batida nova: lança várias de uma vez
    pontoBatidaEditando = b ? b.id : null
    $("form-batida").reset()
    mostrarMsg($("batida-msg"), "")
    $("batida-titulo").textContent = b ? "Editar batida" : "Nova batida"
    $("batida-dia").value = b ? b.dia : pontoDia
    $("batida-hora").value = b ? b.hora.slice(0, 5) : horaAgora()
    $("batida-seguinte").checked = b ? !!b.dia_seguinte : false
    $("modal-batida").style.display = "flex"
    $("batida-hora").focus()
}

function fecharModalBatida() {
    $("modal-batida").style.display = "none"
    pontoBatidaEditando = null
}

$("batida-cancelar").addEventListener("click", fecharModalBatida)
$("modal-batida").addEventListener("click", (e) => {
    if (e.target === $("modal-batida")) fecharModalBatida()
})

$("form-batida").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("batida-msg")
    const botao = $("batida-salvar")
    const dia = $("batida-dia").value
    const hora = $("batida-hora").value
    const seguinte = $("batida-seguinte").checked

    if (!dia) { mostrarMsg(msg, "Escolha o dia do turno.", "erro"); return }
    if (!hora) { mostrarMsg(msg, "Informe o horário.", "erro"); return }
    if (!pontoEmpregoId) { mostrarMsg(msg, "Cadastre um emprego primeiro.", "erro"); return }

    botao.disabled = true
    const { error } = pontoBatidaEditando
        ? await sb.from("ponto_batidas").update({ dia, hora, dia_seguinte: seguinte }).eq("id", pontoBatidaEditando)
        : await sb.from("ponto_batidas").insert({ emprego_id: pontoEmpregoId, dia, hora, dia_seguinte: seguinte })
    botao.disabled = false

    if (error) {
        mostrarMsg(msg, error.message && error.message.includes("Limite")
            ? error.message : "Não foi possível salvar a batida.", "erro")
        return
    }
    fecharModalBatida()
    pontoDia = dia
    await carregarPonto()
})

// ---------- Modal: ocorrência ----------
// O adicional só aparece quando o tipo é "Hora extra paga"
function pontoSincronizarAdicional() {
    const extra = $("ocorrencia-tipo").value === "hora_extra_paga"
    $("ocorrencia-adicional-box").style.display = extra ? "" : "none"
    $("ocorrencia-adicional-outro").style.display = extra && $("ocorrencia-adicional").value === "outro" ? "" : "none"
}
$("ocorrencia-tipo").addEventListener("change", pontoSincronizarAdicional)
$("ocorrencia-adicional").addEventListener("change", pontoSincronizarAdicional)

function abrirModalOcorrencia() {
    $("form-ocorrencia").reset()
    pontoSincronizarAdicional()
    mostrarMsg($("ocorrencia-msg"), "")
    $("ocorrencia-dia").value = pontoDia
    $("modal-ocorrencia").style.display = "flex"
}

function fecharModalOcorrencia() {
    $("modal-ocorrencia").style.display = "none"
}

$("ocorrencia-cancelar").addEventListener("click", fecharModalOcorrencia)
$("modal-ocorrencia").addEventListener("click", (e) => {
    if (e.target === $("modal-ocorrencia")) fecharModalOcorrencia()
})

$("form-ocorrencia").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("ocorrencia-msg")
    const botao = $("ocorrencia-salvar")
    const dia = $("ocorrencia-dia").value
    const tipo = $("ocorrencia-tipo").value
    const observacao = $("ocorrencia-obs").value.trim() || null

    if (!dia) { mostrarMsg(msg, "Escolha o dia.", "erro"); return }
    if (!pontoEmpregoId) { mostrarMsg(msg, "Cadastre um emprego primeiro.", "erro"); return }

    let adicional = null
    if (tipo === "hora_extra_paga") {
        const escolha = $("ocorrencia-adicional").value
        adicional = escolha === "auto" ? null : parseInt(escolha === "outro" ? $("ocorrencia-adicional-outro").value : escolha, 10)
        if (adicional !== null && (!Number.isInteger(adicional) || adicional < 0 || adicional > 300)) {
            mostrarMsg(msg, "Informe o adicional entre 0 e 300%.", "erro")
            return
        }
    }

    botao.disabled = true
    const { error } = await sb.from("ponto_ocorrencias").insert({ emprego_id: pontoEmpregoId, dia, tipo, observacao, adicional_pct: adicional })
    botao.disabled = false

    if (error) {
        mostrarMsg(msg, error.code === "23505"
            ? "Essa ocorrência já está registrada neste dia."
            : "Não foi possível salvar a ocorrência.", "erro")
        return
    }
    fecharModalOcorrencia()
    pontoDia = dia
    await carregarPonto()
})

// ============================================================
// NOVO EMPREGO: PASSO A PASSO
// ============================================================
const GUIA_PASSOS = 6
const GUIA_TITULOS = ["Nome do emprego", "Ciclo da folha", "Jornada semanal", "Salário", "Horas extras", "Confirmar"]
const GUIA_JORNADAS = { // minutos, de domingo a sábado
    "40":  [0, 480, 480, 480, 480, 480, 0],
    "44a": [0, 540, 540, 540, 540, 480, 0],
    "44b": [0, 440, 440, 440, 440, 440, 440]
}
const GUIA_DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
let guiaPasso = 1
let guiaDivisorManual = false
let guiaDivisorSugerido = 220

function guiaLerCargas() {
    const cargas = []
    for (let i = 0; i < 7; i++) {
        if (!$("ponto-dia-" + i).checked) { cargas.push(0); continue }
        const v = pontoMinutos($("ponto-carga-" + i).value)
        if (!v) return null
        cargas.push(v)
    }
    return cargas
}

function guiaAplicarJornada(cargas) {
    for (let i = 0; i < 7; i++) {
        $("ponto-dia-" + i).checked = cargas[i] > 0
        if (cargas[i] > 0) $("ponto-carga-" + i).value = pontoHora(cargas[i])
    }
    guiaAtualizarDias()
}

function guiaAtualizarDias() {
    let semana = 0
    for (let i = 0; i < 7; i++) {
        const marcado = $("ponto-dia-" + i).checked
        $("ponto-carga-" + i).disabled = !marcado
        if (marcado) semana += pontoMinutos($("ponto-carga-" + i).value) || 0
    }
    $("guia-semana").textContent = semana ? "Total semanal: " + pontoHora(semana) + " h" : "Marque pelo menos um dia."
    guiaDivisorSugerido = Math.round(semana / 60 * 5) // 44 h → 220, 40 h → 200, 36 h → 180
    if (!guiaDivisorManual && guiaDivisorSugerido > 0) $("guia-divisor").value = guiaDivisorSugerido
}

function guiaAtualizarCiclo() {
    const f = parseInt($("emprego-inicio").value, 10)
    const previa = $("guia-ciclo-previa")
    if (!f || f < 1 || f > 28) { previa.textContent = ""; return }
    const per = pontoPeriodo(f, hojeISO())
    previa.textContent = "Ciclo atual: " + formatarData(per.ini) + " a " + formatarData(per.fim)
        + (f === 1 ? " (mês cheio)." : ". A folha fecha no dia " + (f - 1) + ".")
}

function guiaAtualizarHoraPrevia() {
    const salario = lerReaisEmCentavos($("guia-salario").value)
    const divisor = parseInt($("guia-divisor").value, 10)
    $("guia-hora-previa").textContent = salario && divisor > 0
        ? "Cada hora normal vale " + formatarReais(Math.round(salario / divisor)) + "." : ""
    $("guia-divisor-dica").textContent = guiaDivisorSugerido > 0
        ? "Sugerido pela sua jornada: " + guiaDivisorSugerido + " h por mês." : ""
}

function guiaValidar(n) {
    if (n === 1 && !$("emprego-nome").value.trim()) return "Dê um nome ao emprego."
    if (n === 2) {
        const f = parseInt($("emprego-inicio").value, 10)
        if (!f || f < 1 || f > 28) return "O ciclo deve começar entre o dia 1 e o dia 28."
    }
    if (n === 3) {
        const c = guiaLerCargas()
        if (!c) return "Informe as horas dos dias marcados."
        if (!c.some(v => v > 0)) return "Marque pelo menos um dia de trabalho."
    }
    if (n === 4) {
        const t = $("guia-salario").value.trim()
        const s = t ? lerReaisEmCentavos(t) : null
        if (t && (!s || s <= 0 || s > 1000000000)) return "Informe o salário, por exemplo 3.500,00."
        const d = parseInt($("guia-divisor").value, 10)
        if (!d || d < 1 || d > 744) return "O divisor de horas deve ficar entre 1 e 744."
    }
    if (n === 5) {
        for (const id of ["guia-ad-util", "guia-ad-sabado", "guia-ad-domingo", "guia-ad-feriado"]) {
            const v = parseInt($(id).value, 10)
            if (!Number.isInteger(v) || v < 0 || v > 300) return "Os adicionais devem ficar entre 0 e 300%."
        }
    }
    return ""
}

function guiaMontarResumo() {
    const box = $("guia-resumo")
    box.innerHTML = ""
    const cargas = guiaLerCargas() || []
    const f = parseInt($("emprego-inicio").value, 10)
    const per = pontoPeriodo(f, hojeISO())
    const t = $("guia-salario").value.trim()
    const s = t ? lerReaisEmCentavos(t) : null
    const d = parseInt($("guia-divisor").value, 10)

    const itens = [
        ["Emprego", $("emprego-nome").value.trim()],
        ["Ciclo da folha", "Começa no dia " + f + " (atual: " + formatarData(per.ini) + " a " + formatarData(per.fim) + ")"],
        ["Jornada", cargas.map((v, i) => v ? GUIA_DIAS[i] + " " + pontoHora(v) : "").filter(Boolean).join(" · ")],
        ["Salário", s ? formatarReais(s) + " · hora normal " + formatarReais(Math.round(s / d)) + " (÷ " + d + " h)" : "Não informado"],
        ["Horas extras", "Dias úteis " + $("guia-ad-util").value + "% · sábados " + $("guia-ad-sabado").value
            + "% · domingos " + $("guia-ad-domingo").value + "% · feriados " + $("guia-ad-feriado").value + "%"]
    ]
    itens.forEach(([rotulo, valor]) => {
        const p = document.createElement("p")
        p.className = "guia-item"
        const small = document.createElement("small")
        small.textContent = rotulo
        p.appendChild(small)
        p.appendChild(document.createTextNode(valor))
        box.appendChild(p)
    })
}

function guiaMostrarPasso(n) {
    guiaPasso = n
    document.querySelectorAll("[data-guia]").forEach(s => {
        s.style.display = Number(s.dataset.guia) === n ? "" : "none"
    })
    $("guia-titulo").textContent = GUIA_TITULOS[n - 1]
    $("guia-passo").textContent = "Passo " + n + " de " + GUIA_PASSOS
    $("guia-barra").style.width = Math.round(n / GUIA_PASSOS * 100) + "%"
    $("guia-voltar").textContent = n === 1 ? "Cancelar" : "Voltar"
    $("guia-avancar").textContent = n === GUIA_PASSOS ? "Criar emprego" : "Continuar"
    mostrarMsg($("emprego-msg"), "")
    if (n === 2) guiaAtualizarCiclo()
    if (n === 3 || n === 4) guiaAtualizarDias()
    if (n === 4) guiaAtualizarHoraPrevia()
    if (n === GUIA_PASSOS) guiaMontarResumo()
}

function abrirModalEmprego() {
    $("form-emprego").reset()
    guiaDivisorManual = false
    guiaDivisorSugerido = 220
    guiaMostrarPasso(1)
    $("modal-emprego").style.display = "flex"
    $("emprego-nome").focus()
}

function fecharModalEmprego() {
    $("modal-emprego").style.display = "none"
}

async function guiaCriar() {
    const botao = $("guia-avancar")
    const t = $("guia-salario").value.trim()
    const ancora = somarDias(hojeISO(), -new Date().getDay()) // último domingo; cargas de domingo a sábado

    botao.disabled = true
    const { data, error } = await sb.rpc("criar_ponto_emprego_guiado", {
        p_nome: $("emprego-nome").value.trim(),
        p_ancora: ancora,
        p_fechamento_dia: parseInt($("emprego-inicio").value, 10),
        p_cargas: guiaLerCargas(),
        p_salario_centavos: t ? lerReaisEmCentavos(t) : null,
        p_divisor: parseInt($("guia-divisor").value, 10),
        p_adic_util: parseInt($("guia-ad-util").value, 10),
        p_adic_sabado: parseInt($("guia-ad-sabado").value, 10),
        p_adic_domingo: parseInt($("guia-ad-domingo").value, 10),
        p_adic_feriado: parseInt($("guia-ad-feriado").value, 10)
    })
    botao.disabled = false

    if (error) {
        mostrarMsg($("emprego-msg"), error.message && error.message.includes("Limite")
            ? error.message : "Não foi possível criar o emprego. Confira os campos.", "erro")
        return
    }
    fecharModalEmprego()
    pontoEmpregoId = data
    pontoDia = hojeISO()
    pontoMostrarAba("dia")
    await carregarPonto()
}

function guiaAvancar() {
    const erro = guiaValidar(guiaPasso)
    if (erro) { mostrarMsg($("emprego-msg"), erro, "erro"); return }
    if (guiaPasso < GUIA_PASSOS) guiaMostrarPasso(guiaPasso + 1)
    else guiaCriar()
}

for (let i = 0; i < 7; i++) {
    $("ponto-dia-" + i).addEventListener("change", guiaAtualizarDias)
    $("ponto-carga-" + i).addEventListener("input", guiaAtualizarDias)
}
document.querySelectorAll("[data-jornada]").forEach(b => {
    b.addEventListener("click", () => {
        guiaDivisorManual = false
        guiaAplicarJornada(GUIA_JORNADAS[b.dataset.jornada])
    })
})
$("emprego-inicio").addEventListener("input", guiaAtualizarCiclo)
$("guia-salario").addEventListener("input", guiaAtualizarHoraPrevia)
$("guia-divisor").addEventListener("input", () => { guiaDivisorManual = true; guiaAtualizarHoraPrevia() })
$("guia-avancar").addEventListener("click", guiaAvancar)
$("guia-voltar").addEventListener("click", () => {
    if (guiaPasso === 1) fecharModalEmprego()
    else guiaMostrarPasso(guiaPasso - 1)
})
$("form-emprego").addEventListener("submit", (e) => { e.preventDefault(); guiaAvancar() })
$("modal-emprego").addEventListener("click", (e) => {
    if (e.target === $("modal-emprego")) fecharModalEmprego()
})

// ============================================================
// EXTRATO EM PDF (impressão do navegador)
// ============================================================
let pontoTituloOriginal = ""

// Ciclo atual e os 2 completos anteriores (o resto é apagado pela limpeza)
function pontoPreencherCiclos() {
    const sel = $("ponto-extrato-ciclo")
    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    const antes = sel.value
    sel.innerHTML = ""
    if (!emp) return
    let per = pontoPeriodo(emp.fechamento_dia, hojeISO())
    for (let i = 0; i < 3; i++) {
        const op = document.createElement("option")
        op.value = per.ini + "|" + per.fim
        op.textContent = formatarData(per.ini) + " a " + formatarData(per.fim) + (i === 0 ? " (atual)" : "")
        sel.appendChild(op)
        per = pontoPeriodo(emp.fechamento_dia, somarDias(per.ini, -1))
    }
    if (antes && [...sel.options].some(o => o.value === antes)) sel.value = antes
}

// "Sex 16/10"
function pontoRotuloFolha(iso) {
    const [a, m, d] = iso.split("-").map(Number)
    let s = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")
    s = s.charAt(0).toUpperCase() + s.slice(1)
    return s + " " + pad2(d) + "/" + pad2(m)
}

function pontoMontarFolha(emp, ini, fim, linhas, tot, bats, ocs) {
    const porDia = {}
    linhas.forEach(l => { porDia[l.dia] = l })

    const cont = {}
    bats.forEach(b => { cont[b.dia] = (cont[b.dia] || 0) + 1 })
    const pares = Math.ceil(Math.max(4, ...Object.values(cont)) / 2)
    const nBat = pares * 2

    const folha = document.createElement("div")
    folha.className = "folha"

    const h = document.createElement("h1")
    h.textContent = "Extrato · " + formatarData(ini) + " - " + formatarData(fim)
    folha.appendChild(h)

    const sub = document.createElement("p")
    sub.className = "folha-sub"
    sub.textContent = emp.nome
    folha.appendChild(sub)

    const tabela = document.createElement("table")
    const thead = document.createElement("thead")
    const trh = document.createElement("tr")
    const cab = ["Data"]
    for (let i = 0; i < pares; i++) cab.push("Ent.", "Saída")
    cab.push("Trab.", "Saldo", "Ocorrências")
    cab.forEach(t => {
        const th = document.createElement("th")
        th.textContent = t
        trh.appendChild(th)
    })
    thead.appendChild(trh)
    tabela.appendChild(thead)

    const tbody = document.createElement("tbody")
    let dia = ini
    while (dia <= fim) {
        const l = porDia[dia] || { previsto_min: 0, trabalhado_min: 0, saldo_min: 0, paga: false }
        const doDia = bats.filter(b => b.dia === dia)
        const ocDia = ocs.filter(o => o.dia === dia)
        const temAlgo = l.previsto_min > 0 || doDia.length > 0 || ocDia.length > 0

        const tr = document.createElement("tr")
        if (!l.previsto_min) tr.className = "folga"
        const cel = (txt, cls) => {
            const td = document.createElement("td")
            if (cls) td.className = cls
            td.textContent = txt
            tr.appendChild(td)
            return td
        }

        cel(pontoRotuloFolha(dia), "esq")
        if (!doDia.length && l.previsto_min > 0 && !ocDia.length) {
            cel("Nenhum ponto registrado!", "nada").colSpan = nBat
        } else {
            for (let i = 0; i < nBat; i++) {
                const b = doDia[i]
                cel(b ? b.hora.slice(0, 5) + (b.dia_seguinte ? " +1" : "") : "")
            }
        }
        cel(temAlgo ? pontoHora(l.trabalhado_min) : "")
        cel(temAlgo ? pontoHora(l.saldo_min, true) + (l.paga ? " P" : "") : "")

        // o "P" já aparece no saldo; só entra na coluna se tiver observação
        const textos = ocDia
            .filter(o => o.tipo !== "hora_extra_paga" || o.observacao)
            .map(o => [o.tipo === "hora_extra_paga" ? "" : (PONTO_TIPOS[o.tipo] || o.tipo), o.observacao || ""]
                .filter(Boolean).join(" · "))
        cel(textos.join("; "), "esq")

        tbody.appendChild(tr)
        dia = somarDias(dia, 1)
    }
    tabela.appendChild(tbody)
    folha.appendChild(tabela)

    const totais = document.createElement("p")
    totais.className = "folha-totais"
    totais.textContent = "Previsto: " + pontoHora(tot.previsto_min)
        + " · Trab.: " + pontoHora(tot.trabalhado_min)
        + " · Banco de horas: " + pontoHora(tot.saldo_banco_min, true)
    folha.appendChild(totais)

    const notas = ["P = hora extra paga (não entra no banco de horas)"]
    if (bats.some(b => b.dia_seguinte)) notas.push("+1 = batida depois da meia-noite")
    notas.forEach(t => {
        const p = document.createElement("p")
        p.className = "folha-nota"
        p.textContent = t
        folha.appendChild(p)
    })
    const gerado = document.createElement("p")
    gerado.className = "folha-nota"
    gerado.textContent = "Gerado pelo app Notas em " + new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    folha.appendChild(gerado)

    return folha
}

async function pontoGerarExtrato() {
    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    const escolha = $("ponto-extrato-ciclo").value
    if (!emp || !escolha) return

    const [ini, fim] = escolha.split("|")
    const hoje = hojeISO()
    const fimEfetivo = fim > hoje ? hoje : fim // ciclo em andamento: até hoje

    const botao = $("ponto-extrato-gerar")
    botao.disabled = true
    mostrarMsg($("ponto-msg"), "Montando o extrato…")

    const [rd, rt, rb, ro] = await Promise.all([
        sb.rpc("ponto_dias", { p_emprego: emp.id, p_inicio: ini, p_fim: fimEfetivo }),
        sb.rpc("ponto_total", { p_emprego: emp.id, p_inicio: ini, p_fim: fimEfetivo }),
        sb.from("ponto_batidas").select("dia, hora, dia_seguinte")
            .eq("emprego_id", emp.id).gte("dia", ini).lte("dia", fimEfetivo)
            .order("dia").order("dia_seguinte").order("hora"),
        sb.from("ponto_ocorrencias").select("dia, tipo, observacao")
            .eq("emprego_id", emp.id).gte("dia", ini).lte("dia", fimEfetivo)
            .order("dia").order("created_at")
    ])
    botao.disabled = false

    if (rd.error || rt.error || rb.error || ro.error) {
        mostrarMsg($("ponto-msg"), "Não foi possível montar o extrato.", "erro")
        return
    }

    const tot = (rt.data && rt.data[0]) || { previsto_min: 0, trabalhado_min: 0, saldo_banco_min: 0 }
    $("ponto-folha").replaceChildren(
        pontoMontarFolha(emp, ini, fimEfetivo, rd.data || [], tot, rb.data || [], ro.data || [])
    )
    mostrarMsg($("ponto-msg"), "")

    pontoTituloOriginal = document.title
    document.title = "Extrato ponto " + ini + " a " + fimEfetivo // vira o nome do PDF
    document.body.classList.add("imprimindo")
    window.print()
}

window.addEventListener("afterprint", () => {
    if (!document.body.classList.contains("imprimindo")) return
    document.body.classList.remove("imprimindo")
    $("ponto-folha").innerHTML = ""
    if (pontoTituloOriginal) document.title = pontoTituloOriginal
})

$("ponto-extrato-gerar").addEventListener("click", pontoGerarExtrato)

// ============================================================
// SALÁRIO E HORAS EXTRAS
// ============================================================
function renderPontoDinheiro(emp, resumo) {
    const tabela = $("ponto-valores-tabela")
    const corpo = $("ponto-dinheiro-corpo")
    tabela.innerHTML = ""
    corpo.innerHTML = ""

    const linha = (rotulo, valor) => {
        const a = document.createElement("span")
        a.textContent = rotulo
        const b = document.createElement("b")
        b.textContent = valor
        tabela.appendChild(a)
        tabela.appendChild(b)
    }
    const add = (txt, cls) => {
        const p = document.createElement("p")
        if (cls) p.className = cls
        p.textContent = txt
        corpo.appendChild(p)
    }

    if (!emp.salario_centavos) {
        const p = document.createElement("span")
        p.textContent = "Informe o salário no lápis ao lado do emprego (no topo) para ver quanto vale cada hora e as horas extras."
        p.style.gridColumn = "1 / -1"
        tabela.appendChild(p)
        $("ponto-extras-box").style.display = "none"
        $("ponto-config-salario").textContent = "Informar salário"
        return
    }
    $("ponto-extras-box").style.display = ""
    $("ponto-config-salario").textContent = "Editar salário"

    const hora = Number(emp.salario_centavos) / emp.divisor_horas
    linha("Salário base", formatarReais(Number(emp.salario_centavos)))
    linha("Horas por mês", emp.divisor_horas + " h")
    linha("Hora normal", formatarReais(Math.round(hora)))
    ;[
        ["Hora extra · dias úteis", emp.adicional_util_pct],
        ["Hora extra · sábados", emp.adicional_sabado_pct],
        ["Hora extra · domingos", emp.adicional_domingo_pct],
        ["Hora extra · feriados", emp.adicional_feriado_pct]
    ].forEach(([rotulo, p]) => {
        linha(rotulo + " (" + p + "%)", formatarReais(Math.round(hora * (1 + p / 100))))
    })

    const porTaxa = resumo.filter(r => r.adicional_pct !== null)
    const total = resumo.find(r => r.adicional_pct === null)
    if (!porTaxa.length) {
        add("Nenhuma hora extra paga neste ciclo.")
    } else {
        porTaxa.forEach(r => add(r.adicional_pct + "% · " + pontoHora(Number(r.extra_min)) + " · " + formatarReais(Number(r.valor_centavos))))
        if (total) add("Total: " + formatarReais(Number(total.valor_centavos)), "total")
    }
    add("Estimativa bruta, só com o salário base: não inclui DSR, descontos nem adicionais.", "aviso")
}

function atualizarPreviaSalario() {
    const salario = lerReaisEmCentavos($("salario-valor").value)
    const divisor = parseInt($("salario-divisor").value, 10)
    const previa = $("salario-previa")
    if (!salario || !divisor || divisor < 1) { previa.textContent = ""; return }
    const hora = salario / divisor
    previa.textContent = "Hora normal: " + formatarReais(Math.round(hora))
}

function abrirModalSalario() {
    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    if (!emp) return
    $("form-salario").reset()
    mostrarMsg($("salario-msg"), "")
    $("salario-valor").value = emp.salario_centavos
        ? (Number(emp.salario_centavos) / 100).toFixed(2).replace(".", ",") : ""
    $("salario-divisor").value = emp.divisor_horas || 220
    $("salario-ad-util").value = emp.adicional_util_pct
    $("salario-ad-sabado").value = emp.adicional_sabado_pct
    $("salario-ad-domingo").value = emp.adicional_domingo_pct
    $("salario-ad-feriado").value = emp.adicional_feriado_pct
    atualizarPreviaSalario()
    $("modal-salario").style.display = "flex"
    $("salario-valor").focus()
}

function fecharModalSalario() {
    $("modal-salario").style.display = "none"
}

$("ponto-config-salario").addEventListener("click", abrirModalSalario)
$("salario-cancelar").addEventListener("click", fecharModalSalario)
$("modal-salario").addEventListener("click", (e) => {
    if (e.target === $("modal-salario")) fecharModalSalario()
})
;["salario-valor", "salario-divisor"].forEach(id => $(id).addEventListener("input", atualizarPreviaSalario))

$("form-salario").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("salario-msg")
    const botao = $("salario-salvar")

    const texto = $("salario-valor").value.trim()
    const salario = texto ? lerReaisEmCentavos(texto) : null // vazio = tirar o salário
    const divisor = parseInt($("salario-divisor").value, 10)

    if (texto && (!salario || salario <= 0 || salario > 1000000000)) {
        mostrarMsg(msg, "Informe o salário, por exemplo 3.500,00.", "erro"); return
    }
    if (!divisor || divisor < 1 || divisor > 744) {
        mostrarMsg(msg, "O divisor de horas deve ficar entre 1 e 744.", "erro"); return
    }
    if (!pontoEmpregoId) return

    const adic = ["util", "sabado", "domingo", "feriado"].map(k => parseInt($("salario-ad-" + k).value, 10))
    if (adic.some(v => !Number.isInteger(v) || v < 0 || v > 300)) {
        mostrarMsg(msg, "Os adicionais devem ficar entre 0 e 300%.", "erro"); return
    }

    botao.disabled = true
    const { error } = await sb.rpc("definir_ponto_config", {
        p_emprego: pontoEmpregoId,
        p_salario_centavos: salario,
        p_divisor: divisor,
        p_adic_util: adic[0],
        p_adic_sabado: adic[1],
        p_adic_domingo: adic[2],
        p_adic_feriado: adic[3]
    })
    botao.disabled = false

    if (error) { mostrarMsg(msg, "Não foi possível salvar. Tente de novo.", "erro"); return }
    fecharModalSalario()
    await carregarPonto()
})

// ============================================================
// ABAS INTERNAS DO PONTO
// ============================================================
function pontoMostrarAba(nome) {
    document.querySelectorAll("[data-ponto-aba]").forEach(b => {
        b.classList.toggle("ativa", b.dataset.pontoAba === nome)
    })
    document.querySelectorAll("[data-ponto-sec]").forEach(s => {
        s.style.display = s.dataset.pontoSec === nome ? "" : "none"
    })
}

document.querySelectorAll("[data-ponto-aba]").forEach(b => {
    b.addEventListener("click", () => pontoMostrarAba(b.dataset.pontoAba))
})


// ============================================================
// EDITAR JORNADA
// ============================================================
function jorLerCargas() {
    const cargas = []
    for (let i = 0; i < 7; i++) {
        if (!$("jor-dia-" + i).checked) { cargas.push(0); continue }
        const v = pontoMinutos($("jor-carga-" + i).value)
        if (!v) return null
        cargas.push(v)
    }
    return cargas
}

function jorAtualizar() {
    let semana = 0
    for (let i = 0; i < 7; i++) {
        const marcado = $("jor-dia-" + i).checked
        $("jor-carga-" + i).disabled = !marcado
        if (marcado) semana += pontoMinutos($("jor-carga-" + i).value) || 0
    }
    $("jor-semana").textContent = semana ? "Total semanal: " + pontoHora(semana) + " h" : "Marque pelo menos um dia."
}

function jorAplicar(cargas) {
    for (let i = 0; i < 7; i++) {
        $("jor-dia-" + i).checked = cargas[i] > 0
        if (cargas[i] > 0) $("jor-carga-" + i).value = pontoHora(cargas[i])
    }
    jorAtualizar()
}

async function abrirModalJornada() {
    if (!pontoEmpregoId) return
    $("form-jornada").reset()
    mostrarMsg($("jor-msg"), "")

    const [re, rc] = await Promise.all([
        sb.from("ponto_empregos").select("ancora").eq("id", pontoEmpregoId).single(),
        sb.from("ponto_ciclo").select("posicao, carga_minutos").eq("emprego_id", pontoEmpregoId).order("posicao")
    ])
    if (re.error || rc.error || !rc.data.length) {
        mostrarMsg($("ponto-msg"), "Não foi possível carregar a jornada.", "erro")
        return
    }

    const cargas = [0, 0, 0, 0, 0, 0, 0]
    const n = rc.data.length
    let aviso = ""
    if (n === 7) {
        const [a, m, d] = re.data.ancora.split("-").map(Number)
        const dow = new Date(a, m - 1, d).getDay() // dia da semana da posição 0
        rc.data.forEach(r => { cargas[(dow + r.posicao) % 7] = r.carga_minutos })
    } else {
        GUIA_JORNADAS["40"].forEach((v, i) => { cargas[i] = v })
        aviso = "Este emprego usa um ciclo de " + n + " dias. Ao salvar, ele passa a ser semanal."
    }
    jorAplicar(cargas)
    if (aviso) mostrarMsg($("jor-msg"), aviso, "erro")
    $("modal-jornada").style.display = "flex"
}

function fecharModalJornada() {
    $("modal-jornada").style.display = "none"
}

$("ponto-editar-jornada").addEventListener("click", abrirModalJornada)
$("jor-cancelar").addEventListener("click", fecharModalJornada)
$("modal-jornada").addEventListener("click", (e) => {
    if (e.target === $("modal-jornada")) fecharModalJornada()
})
for (let i = 0; i < 7; i++) {
    $("jor-dia-" + i).addEventListener("change", jorAtualizar)
    $("jor-carga-" + i).addEventListener("input", jorAtualizar)
}
document.querySelectorAll("[data-jor]").forEach(b => {
    b.addEventListener("click", () => jorAplicar(GUIA_JORNADAS[b.dataset.jor]))
})

$("form-jornada").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("jor-msg")
    const botao = $("jor-salvar")
    const cargas = jorLerCargas()

    if (!cargas) { mostrarMsg(msg, "Informe as horas dos dias marcados.", "erro"); return }
    if (!cargas.some(v => v > 0)) { mostrarMsg(msg, "Marque pelo menos um dia de trabalho.", "erro"); return }
    if (!pontoEmpregoId) return

    const ancora = somarDias(hojeISO(), -new Date().getDay()) // último domingo, igual ao cadastro

    botao.disabled = true
    const { error } = await sb.rpc("editar_ponto_jornada", {
        p_emprego: pontoEmpregoId,
        p_ancora: ancora,
        p_cargas: cargas
    })
    botao.disabled = false

    if (error) { mostrarMsg(msg, "Não foi possível salvar a jornada. Tente de novo.", "erro"); return }
    fecharModalJornada()
    await carregarPonto()
    mostrarMsg($("ponto-msg"), "Jornada atualizada.", "ok")
})


// ============================================================
// OPÇÕES DO EMPREGO (lápis ao lado do nome)
// ============================================================
function abrirOpcoesEmprego() {
    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    if (!emp) return
    $("emprego-opcoes-titulo").textContent = emp.nome
    $("modal-emprego-opcoes").style.display = "flex"
}

function fecharOpcoesEmprego() {
    $("modal-emprego-opcoes").style.display = "none"
}

$("ponto-editar-emprego").addEventListener("click", abrirOpcoesEmprego)
$("emprego-opcoes-fechar").addEventListener("click", fecharOpcoesEmprego)
$("modal-emprego-opcoes").addEventListener("click", (e) => {
    if (e.target === $("modal-emprego-opcoes")) fecharOpcoesEmprego()
})
// cada opção abre a sua própria janela, então o menu fecha ao tocar
;["ponto-config-salario", "ponto-editar-jornada", "ponto-apagar-emprego"].forEach(id => {
    $(id).addEventListener("click", fecharOpcoesEmprego)
})

// ============================================================
// LANÇAR BATIDAS DE UM DIA (várias de uma vez)
// ============================================================
const LOTE_MAX = 20
let loteExistentes = [] // batidas que o dia escolhido já tem
let loteToken = 0

// Entrada/Saída conforme a posição, contando as batidas que o dia já tem
function loteRotulos() {
    const campos = $("lote-campos").children
    for (let i = 0; i < campos.length; i++) {
        const pos = loteExistentes.length + i
        campos[i].querySelector("label").textContent = (pos % 2 === 0 ? "Entrada " : "Saída ") + (Math.floor(pos / 2) + 1)
    }
}

function loteAdicionarCampo() {
    const box = $("lote-campos")
    if (box.children.length >= LOTE_MAX) return
    const i = box.children.length
    const wrap = document.createElement("div")
    const lab = document.createElement("label")
    lab.htmlFor = "lote-h-" + i
    const inp = document.createElement("input")
    inp.type = "time"
    inp.id = "lote-h-" + i
    wrap.appendChild(lab)
    wrap.appendChild(inp)
    box.appendChild(wrap)
}

function loteLimparCampos() {
    $("lote-campos").innerHTML = ""
    for (let i = 0; i < 4; i++) loteAdicionarCampo()
    loteRotulos()
}

async function loteCarregarExistentes() {
    const dia = $("lote-dia").value
    const token = ++loteToken
    loteExistentes = []
    $("lote-existentes").textContent = ""
    loteRotulos()
    if (!dia || !pontoEmpregoId) return

    const { data, error } = await sb.from("ponto_batidas").select("hora, dia_seguinte")
        .eq("emprego_id", pontoEmpregoId).eq("dia", dia)
        .order("dia_seguinte").order("hora")
    if (token !== loteToken || error) return

    loteExistentes = data || []
    $("lote-existentes").textContent = loteExistentes.length
        ? "Já registradas neste dia: " + loteExistentes.map(b => b.hora.slice(0, 5) + (b.dia_seguinte ? " +1" : "")).join(" · ")
        : "Nenhuma batida registrada neste dia."
    loteRotulos()
}

function abrirModalLote() {
    if (!pontoEmpregoId) return
    $("form-lote").reset()
    mostrarMsg($("lote-msg"), "")
    $("lote-dia").value = pontoDia
    loteLimparCampos()
    $("modal-lote").style.display = "flex"
    loteCarregarExistentes()
    $("lote-h-0").focus()
}

function fecharModalLote() {
    $("modal-lote").style.display = "none"
}

$("lote-dia").addEventListener("change", loteCarregarExistentes)
$("lote-mais-par").addEventListener("click", () => {
    loteAdicionarCampo()
    loteAdicionarCampo()
    loteRotulos()
})
$("lote-cancelar").addEventListener("click", fecharModalLote)
$("modal-lote").addEventListener("click", (e) => {
    if (e.target === $("modal-lote")) fecharModalLote()
})

$("form-lote").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("lote-msg")
    const botao = $("lote-salvar")
    const dia = $("lote-dia").value

    if (!dia) { mostrarMsg(msg, "Escolha o dia do turno.", "erro"); return }
    if (!pontoEmpregoId) return

    const horas = [...$("lote-campos").querySelectorAll("input")].map(i => i.value)
    let vazio = false
    for (const h of horas) {
        if (!h) vazio = true
        else if (vazio) { mostrarMsg(msg, "Preencha os horários em ordem, sem pular campos.", "erro"); return }
    }
    const preenchidas = horas.filter(Boolean)
    if (!preenchidas.length) { mostrarMsg(msg, "Informe pelo menos um horário.", "erro"); return }

    // horário menor que o anterior = passou da meia-noite (vale também para o que o dia já tinha)
    const ultimo = loteExistentes[loteExistentes.length - 1]
    let anterior = ultimo ? ultimo.hora.slice(0, 5) : ""
    let seguinte = ultimo ? !!ultimo.dia_seguinte : false
    const linhas = preenchidas.map(h => {
        if (anterior && h < anterior) seguinte = true
        anterior = h
        return { emprego_id: pontoEmpregoId, dia, hora: h, dia_seguinte: seguinte }
    })

    botao.disabled = true
    const { error } = await sb.from("ponto_batidas").insert(linhas)
    botao.disabled = false

    if (error) {
        let texto = "Não foi possível salvar as batidas."
        if (error.message && error.message.includes("Limite")) texto = error.message
        else if (error.code === "23505") texto = "Alguma dessas batidas já existe neste dia."
        mostrarMsg(msg, texto, "erro")
        return
    }

    pontoDia = dia
    const total = linhas.length
    const feito = total + (total === 1 ? " batida registrada" : " batidas registradas")

    if ($("lote-continuar").checked && dia < hojeISO()) {
        const prox = somarDias(dia, 1)
        $("lote-dia").value = prox
        loteLimparCampos()
        loteCarregarExistentes()
        mostrarMsg(msg, feito + " em " + formatarData(dia).slice(0, 5) + ". Agora o dia " + formatarData(prox).slice(0, 5) + ".", "ok")
        $("lote-h-0").focus()
        carregarPonto()
        return
    }

    fecharModalLote()
    await carregarPonto()
    mostrarMsg($("ponto-msg"), feito + ".", "ok")
})

// ============================================================
// CICLOS ANTERIORES (setas na aba Ciclo)
// ============================================================
let pontoCicloOffset = 0 // 0 = ciclo atual; -1 e -2 = os dois completos anteriores
let pontoCicloToken = 0

function pontoPeriodoDe(emp, deslocamento) {
    let per = pontoPeriodo(emp.fechamento_dia, hojeISO())
    for (let i = 0; i < -deslocamento; i++) per = pontoPeriodo(emp.fechamento_dia, somarDias(per.ini, -1))
    return per
}

function pontoAtualizarNavCiclo(emp) {
    if (!emp) return
    const per = pontoPeriodoDe(emp, pontoCicloOffset)
    $("ponto-ciclo-titulo").textContent = formatarData(per.ini).slice(0, 5) + " a " + formatarData(per.fim).slice(0, 5)
        + (pontoCicloOffset === 0 ? " · atual" : "")
    $("ponto-ciclo-ant").disabled = pontoCicloOffset <= -2
    $("ponto-ciclo-prox").disabled = pontoCicloOffset >= 0
}

async function pontoCarregarCicloAntigo() {
    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    if (!emp || pontoCicloOffset === 0) return
    const token = ++pontoCicloToken
    const deslocamento = pontoCicloOffset
    const per = pontoPeriodoDe(emp, deslocamento)
    $("ponto-ciclo-rotulo").textContent = "Carregando…"

    const args = { p_emprego: emp.id, p_inicio: per.ini, p_fim: per.fim }
    const [rd, rt, rv] = await Promise.all([
        sb.rpc("ponto_dias", args),
        sb.rpc("ponto_total", args),
        sb.rpc("ponto_valores", args)
    ])
    if (token !== pontoCicloToken || deslocamento !== pontoCicloOffset) return
    if (rd.error || rt.error || rv.error) {
        mostrarMsg($("ponto-msg"), "Não foi possível carregar este ciclo.", "erro")
        return
    }

    const tot = (rt.data && rt.data[0]) || { previsto_min: 0, trabalhado_min: 0, saldo_banco_min: 0 }
    $("ponto-ciclo-rotulo").textContent = "Ciclo fechado · " + formatarData(per.ini) + " a " + formatarData(per.fim)
        + " (somente leitura)"
    $("ponto-c-previsto").textContent = pontoHora(tot.previsto_min)
    $("ponto-c-trab").textContent = pontoHora(tot.trabalhado_min)
    $("ponto-c-saldo").textContent = pontoHora(tot.saldo_banco_min, true)
    pontoMarcarSaldo($("ponto-c-saldo"), tot.saldo_banco_min)

    pontoCicloSel = ""
    renderPontoDias(rd.data || [], rv.data || [], per)
}

function pontoIrCiclo(delta) {
    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    const novo = pontoCicloOffset + delta
    if (!emp || novo > 0 || novo < -2) return
    pontoCicloOffset = novo
    pontoCicloSel = ""
    pontoAtualizarNavCiclo(emp)
    if (novo === 0) carregarPonto()
    else pontoCarregarCicloAntigo()
}

$("ponto-ciclo-ant").addEventListener("click", () => pontoIrCiclo(-1))
$("ponto-ciclo-prox").addEventListener("click", () => pontoIrCiclo(1))

// ============================================================
// FERIADOS DO ANO
// ============================================================
let feriadosToken = 0

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em "AAAA-MM-DD"
function pontoPascoa(ano) {
    const a = ano % 19
    const b = Math.floor(ano / 100)
    const c = ano % 100
    const d = Math.floor(b / 4)
    const e = b % 4
    const f = Math.floor((b + 8) / 25)
    const g = Math.floor((b - f + 1) / 3)
    const h = (19 * a + b - d - g + 15) % 30
    const i = Math.floor(c / 4)
    const k = c % 4
    const l = (32 + 2 * e + 2 * i - h - k) % 7
    const m = Math.floor((a + 11 * h + 22 * l) / 451)
    const mes = Math.floor((h + l - 7 * m + 114) / 31)
    const dia = ((h + l - 7 * m + 114) % 31) + 1
    return ano + "-" + pad2(mes) + "-" + pad2(dia)
}

// Feriados nacionais. Carnaval e Corpus Christi são ponto facultativo: começam desmarcados.
function pontoFeriadosDoAno(ano) {
    const p = pontoPascoa(ano)
    return [
        { dia: ano + "-01-01", nome: "Confraternização Universal", padrao: true },
        { dia: somarDias(p, -48), nome: "Carnaval (segunda)", padrao: false, facultativo: true },
        { dia: somarDias(p, -47), nome: "Carnaval (terça)", padrao: false, facultativo: true },
        { dia: somarDias(p, -2), nome: "Sexta-feira Santa", padrao: true },
        { dia: ano + "-04-21", nome: "Tiradentes", padrao: true },
        { dia: ano + "-05-01", nome: "Dia do Trabalho", padrao: true },
        { dia: somarDias(p, 60), nome: "Corpus Christi", padrao: false, facultativo: true },
        { dia: ano + "-09-07", nome: "Independência do Brasil", padrao: true },
        { dia: ano + "-10-12", nome: "Nossa Senhora Aparecida", padrao: true },
        { dia: ano + "-11-02", nome: "Finados", padrao: true },
        { dia: ano + "-11-15", nome: "Proclamação da República", padrao: true },
        { dia: ano + "-11-20", nome: "Consciência Negra", padrao: true },
        { dia: ano + "-12-25", nome: "Natal", padrao: true }
    ].sort((x, y) => (x.dia < y.dia ? -1 : 1))
}

// Datas antes deste corte são apagadas pela limpeza do histórico (ciclo atual - 2 meses)
function pontoCorteHistorico(emp) {
    const per = pontoPeriodo(emp.fechamento_dia, hojeISO())
    const [a, m, d] = per.ini.split("-").map(Number)
    const x = new Date(a, m - 3, d)
    return x.getFullYear() + "-" + pad2(x.getMonth() + 1) + "-" + pad2(x.getDate())
}

async function pontoRenderFeriados() {
    const emp = pontoEmpregos.find(e => e.id === pontoEmpregoId)
    if (!emp) return
    const ano = parseInt($("feriados-ano").value, 10)
    const token = ++feriadosToken
    const box = $("feriados-lista")
    box.innerHTML = ""
    mostrarMsg($("feriados-msg"), "")

    const { data, error } = await sb.from("ponto_ocorrencias").select("dia")
        .eq("emprego_id", emp.id).eq("tipo", "feriado")
        .gte("dia", ano + "-01-01").lte("dia", ano + "-12-31")
    if (token !== feriadosToken) return
    if (error) { mostrarMsg($("feriados-msg"), "Não foi possível ler os feriados já registrados.", "erro"); return }

    const jaTem = new Set((data || []).map(r => r.dia))
    const corte = pontoCorteHistorico(emp)

    pontoFeriadosDoAno(ano).forEach(h => {
        const rotulo = document.createElement("label")
        rotulo.className = "check feriado-item"

        const cb = document.createElement("input")
        cb.type = "checkbox"
        cb.dataset.dia = h.dia
        cb.dataset.nome = h.nome

        let aviso = ""
        if (jaTem.has(h.dia)) { cb.disabled = true; cb.checked = true; aviso = "já registrado" }
        else if (h.dia < corte) { cb.disabled = true; aviso = "fora do histórico guardado" }
        else cb.checked = h.padrao
        rotulo.appendChild(cb)

        const texto = document.createElement("span")
        texto.textContent = pontoRotuloCurto(h.dia) + " · " + h.nome
            + (h.facultativo ? " (facultativo)" : "") + (aviso ? " — " + aviso : "")
        rotulo.appendChild(texto)
        box.appendChild(rotulo)
    })
}

function abrirModalFeriados() {
    const sel = $("feriados-ano")
    const ano = new Date().getFullYear()
    sel.innerHTML = ""
    ;[ano, ano + 1].forEach(a => {
        const op = document.createElement("option")
        op.value = String(a)
        op.textContent = String(a)
        sel.appendChild(op)
    })
    $("modal-feriados").style.display = "flex"
    pontoRenderFeriados()
}

function fecharModalFeriados() {
    $("modal-feriados").style.display = "none"
}

// Tenta inserir tudo de uma vez; se algum já existir, insere um a um e ignora os repetidos
async function pontoInserirFeriados(linhas) {
    const tudo = await sb.from("ponto_ocorrencias").insert(linhas)
    if (!tudo.error) return linhas.length
    if (tudo.error.code !== "23505") throw tudo.error
    let novos = 0
    for (const l of linhas) {
        const r = await sb.from("ponto_ocorrencias").insert(l)
        if (!r.error) novos++
        else if (r.error.code !== "23505") throw r.error
    }
    return novos
}

$("ponto-feriados").addEventListener("click", () => { fecharOpcoesEmprego(); abrirModalFeriados() })
$("feriados-ano").addEventListener("change", pontoRenderFeriados)
$("feriados-fechar").addEventListener("click", fecharModalFeriados)
$("modal-feriados").addEventListener("click", (e) => {
    if (e.target === $("modal-feriados")) fecharModalFeriados()
})

$("feriados-salvar").addEventListener("click", async () => {
    const msg = $("feriados-msg")
    const botao = $("feriados-salvar")
    const marcados = [...$("feriados-lista").querySelectorAll("input:checked:not(:disabled)")]
    if (!marcados.length) { mostrarMsg(msg, "Marque pelo menos um feriado.", "erro"); return }
    if (!pontoEmpregoId) return

    const linhas = marcados.map(cb => ({
        emprego_id: pontoEmpregoId, dia: cb.dataset.dia, tipo: "feriado", observacao: cb.dataset.nome
    }))

    botao.disabled = true
    try {
        const novos = await pontoInserirFeriados(linhas)
        fecharModalFeriados()
        await carregarPonto()
        mostrarMsg($("ponto-msg"), novos + (novos === 1 ? " feriado adicionado." : " feriados adicionados."), "ok")
    } catch (erro) {
        mostrarMsg(msg, "Não foi possível adicionar os feriados.", "erro")
    }
    botao.disabled = false
})
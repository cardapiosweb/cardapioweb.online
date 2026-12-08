// ============================================================
// LEMBRETES (aba Notas → Lembretes)
// Carregado depois do ponto.js e antes do ui.js.
// Usa do notas.js: $, sb, hojeISO, somarDias, somarMeses, mesIni, pad2,
// mostrarMsg, criarBotao. Usa do ui.js (se existir): uiToast, uiDesfazer.
// ============================================================
let lemModo = "notas" // "notas" ou "lembretes"
let lemMes = mesIni(hojeISO())
let lemSel = "" // dia escolhido no calendário ("" = próximos)
let lemMarcas = {} // dia -> { pend, feito }
let lemToken = 0
let lemEditando = null
let lemHoje = [] // lembretes de hoje com horário (para o aviso na hora)
let lemAlertados = new Set()
let lemResumoAvisado = false
let lemAtivo = false
let lemDiaResumo = ""

const LEM_SVG_ANT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>'
const LEM_SVG_PROX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
const LEM_SVG_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

// ---------- Helpers ----------
function lemHoraAgora() {
    const d = new Date()
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes())
}

function lemRotulo(iso) {
    const [a, m, d] = iso.split("-").map(Number)
    let s = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")
    s = s.charAt(0).toUpperCase() + s.slice(1)
    return s + " " + pad2(d) + "/" + pad2(m)
}

function lemGrupo(dia, hoje) {
    if (dia < hoje) return "Atrasados"
    if (dia === hoje) return "Hoje"
    if (dia === somarDias(hoje, 1)) return "Amanhã"
    return lemRotulo(dia)
}

// ---------- Interface: barra Notas | Lembretes e painel ----------
const lemBloco = $("painel-bloco")

const lemBarra = document.createElement("div")
lemBarra.className = "abas lem-abas lem-keep"
const lemBtns = {}
;[["notas", "Notas"], ["lembretes", "Lembretes"]].forEach(([chave, texto]) => {
    const b = document.createElement("button")
    b.type = "button"
    b.textContent = texto
    b.className = chave === "notas" ? "ativa" : ""
    b.addEventListener("click", () => lemDefinirModo(chave))
    lemBarra.appendChild(b)
    lemBtns[chave] = b
})
const lemTituloPainel = lemBloco.querySelector(":scope > h1")
if (lemTituloPainel) lemTituloPainel.after(lemBarra)
else lemBloco.insertBefore(lemBarra, lemBloco.firstChild)

const lemPainel = document.createElement("div")
lemPainel.id = "lem-painel"
lemPainel.className = "lem-keep"
lemPainel.innerHTML = `
    <div class="mes-nav" style="margin-top:0;">
        <button type="button" id="lem-ant" aria-label="Mês anterior">${LEM_SVG_ANT}</button>
        <strong id="lem-mes-titulo"></strong>
        <button type="button" id="lem-prox" aria-label="Próximo mês">${LEM_SVG_PROX}</button>
    </div>
    <div class="calendario">
        <div class="cal-semana" aria-hidden="true"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div>
        <div class="cal-grade" id="lem-grade"></div>
    </div>
    <div class="ponto-cal-legenda"><span>Pendente</span><span class="neg">Atrasado</span></div>
    <button type="button" class="btn" id="lem-novo" style="margin:12px 0;">+ Lembrete</button>
    <p class="msg" id="lem-msg" role="status"></p>
    <div class="carteira-filtro" id="lem-filtro" style="display:none;">
        <span id="lem-filtro-rotulo"></span>
        <button type="button" class="btn-sair" id="lem-ver-prox">Ver próximos</button>
    </div>
    <div id="lem-lista"></div>`
lemBarra.after(lemPainel)

// ---------- Janela de novo/editar lembrete ----------
const lemModal = document.createElement("div")
lemModal.className = "modal"
lemModal.id = "modal-lembrete"
lemModal.style.display = "none"
lemModal.innerHTML = `
    <div class="modal-box">
        <h2 id="lem-f-cab">Novo lembrete</h2>
        <form id="lem-form" novalidate>
            <label for="lem-f-titulo">O que lembrar?</label>
            <input type="text" id="lem-f-titulo" maxlength="100" placeholder="Ex: Consulta, pagar boleto" />

            <label for="lem-f-dia">Dia</label>
            <input type="date" id="lem-f-dia" />

            <label for="lem-f-hora">Horário (opcional)</label>
            <input type="time" id="lem-f-hora" />

            <label for="lem-f-obs">Observação (opcional)</label>
            <input type="text" id="lem-f-obs" maxlength="500" />

            <p class="msg" id="lem-f-msg" role="status"></p>
            <div class="modal-acoes">
                <button type="button" class="btn btn-sec" id="lem-f-cancelar">Cancelar</button>
                <button type="submit" class="btn" id="lem-f-salvar">Salvar</button>
            </div>
        </form>
    </div>`
document.body.appendChild(lemModal)

function lemDefinirModo(modo) {
    lemModo = modo
    lemBloco.classList.toggle("modo-lem", modo === "lembretes")
    lemBtns.notas.classList.toggle("ativa", modo === "notas")
    lemBtns.lembretes.classList.toggle("ativa", modo === "lembretes")
    if (modo === "lembretes") carregarLembretes()
}

// A barra some enquanto o editor de notas está aberto
function lemSincronizarBarra() {
    const editando = typeof anotacao !== "undefined" && !!anotacao
    lemBarra.style.display = editando ? "none" : ""
}

// ---------- Carregar ----------
async function carregarLembretes() {
    const token = ++lemToken
    const hoje = hojeISO()
    const mes = lemMes
    renderLemCalendario()
    atualizarFiltroLem()

    let consulta = sb.from("lembretes").select("id, titulo, observacao, dia, hora, feito_em")
    consulta = lemSel
        ? consulta.eq("dia", lemSel)
        : consulta.is("feito_em", null).lte("dia", somarDias(hoje, 30))

    const [rl, rm] = await Promise.all([
        consulta.order("dia").order("hora", { nullsFirst: true }).limit(200),
        sb.from("lembretes").select("dia, feito_em").gte("dia", mes).lt("dia", somarMeses(mes, 1))
    ])
    if (token !== lemToken) return
    if (rl.error || rm.error) {
        mostrarMsg($("lem-msg"), "Não foi possível carregar os lembretes.", "erro")
        return
    }
    mostrarMsg($("lem-msg"), "")

    const marcas = {}
    ;(rm.data || []).forEach(r => {
        const m = marcas[r.dia] || (marcas[r.dia] = { pend: 0, feito: 0 })
        if (r.feito_em) m.feito++
        else m.pend++
    })
    lemMarcas = marcas

    renderLemCalendario()
    renderLemLista(rl.data || [], hoje)
    lemAtualizarResumo(false)
}

function renderLemCalendario() {
    const grade = $("lem-grade")
    grade.innerHTML = ""
    const hoje = hojeISO()
    const [a, m] = lemMes.split("-").map(Number)
    const t = new Date(a, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
    $("lem-mes-titulo").textContent = t.charAt(0).toUpperCase() + t.slice(1)

    const vazios = new Date(a, m - 1, 1).getDay()
    const total = new Date(a, m, 0).getDate()
    for (let i = 0; i < vazios; i++) grade.appendChild(document.createElement("span"))

    for (let d = 1; d <= total; d++) {
        const iso = lemMes.slice(0, 8) + pad2(d)
        const mk = lemMarcas[iso]
        const cls = []
        if (iso === lemSel) cls.push("sel")
        if (iso === hoje) cls.push("hoje")
        if (mk && mk.pend) cls.push(iso < hoje ? "c-atr" : "c-lem")
        else if (mk && mk.feito) cls.push("c-feito")

        const b = document.createElement("button")
        b.type = "button"
        b.textContent = String(d)
        b.className = cls.join(" ")
        b.setAttribute("aria-label", lemRotulo(iso))
        b.addEventListener("click", () => {
            lemSel = iso === lemSel ? "" : iso
            carregarLembretes()
        })
        grade.appendChild(b)
    }
}

function atualizarFiltroLem() {
    $("lem-filtro").style.display = lemSel ? "" : "none"
    if (lemSel) $("lem-filtro-rotulo").textContent = lemRotulo(lemSel)
}

function renderLemLista(linhas, hoje) {
    const lista = $("lem-lista")
    lista.innerHTML = ""

    if (!linhas.length) {
        const p = document.createElement("p")
        p.className = "sub"
        p.textContent = lemSel
            ? "Nenhum lembrete neste dia."
            : "Nada pendente por aqui. Toque em “+ Lembrete” para criar o primeiro."
        lista.appendChild(p)
        return
    }

    let ultimo = ""
    linhas.forEach(l => {
        if (!lemSel) {
            const g = lemGrupo(l.dia, hoje)
            if (g !== ultimo) {
                const h = document.createElement("h3")
                h.className = "lem-grupo" + (g === "Atrasados" ? " atrasado" : "")
                h.textContent = g
                lista.appendChild(h)
                ultimo = g
            }
        }
        lista.appendChild(lemCriarItem(l, hoje))
    })
}

function lemCriarItem(l, hoje) {
    const item = document.createElement("div")
    item.className = "lem-item" + (l.feito_em ? " feito" : "")

    const topo = document.createElement("div")
    topo.className = "lem-topo"

    const check = document.createElement("button")
    check.type = "button"
    check.className = "lem-check"
    check.innerHTML = LEM_SVG_OK
    check.setAttribute("aria-label", l.feito_em ? "Marcar como pendente" : "Marcar como feito")
    check.addEventListener("click", () => lemAlternarFeito(l))
    topo.appendChild(check)

    const texto = document.createElement("div")
    texto.className = "lem-texto"
    const tit = document.createElement("strong")
    tit.className = "lem-titulo"
    tit.textContent = l.titulo
    texto.appendChild(tit)

    const hora = l.hora ? l.hora.slice(0, 5) : ""
    const atrasado = !l.feito_em && l.dia < hoje
    const meta = document.createElement("span")
    meta.className = "lem-meta" + (atrasado ? " atrasado" : "")
    const partes = []
    if (lemSel || atrasado) partes.push(lemRotulo(l.dia))
    partes.push(hora || "O dia todo")
    if (atrasado) partes.push("atrasado")
    meta.textContent = partes.join(" · ")
    texto.appendChild(meta)

    if (l.observacao) {
        const o = document.createElement("p")
        o.className = "lem-obs"
        o.textContent = l.observacao
        texto.appendChild(o)
    }
    topo.appendChild(texto)
    item.appendChild(topo)

    const acoes = document.createElement("div")
    acoes.className = "lem-acoes"
    acoes.appendChild(criarBotao("Editar", () => abrirModalLembrete(l)))
    acoes.appendChild(criarBotao("Adiar 1 dia", () => lemAdiar(l)))
    acoes.appendChild(criarBotao("Apagar", () => lemApagar(l)))
    item.appendChild(acoes)
    return item
}

// ---------- Ações ----------
function lemRecarregar() {
    const visivel = $("painel-bloco").style.display !== "none"
    if (lemModo === "lembretes" && visivel) carregarLembretes()
    else lemAtualizarResumo(false)
}

async function lemDefinirFeito(id, feito) {
    const { error } = await sb.from("lembretes").update({ feito_em: feito ? new Date().toISOString() : null }).eq("id", id)
    if (error) { mostrarMsg($("lem-msg"), "Não foi possível atualizar o lembrete.", "erro"); return false }
    return true
}

async function lemAlternarFeito(l) {
    const virouFeito = !l.feito_em
    if (!(await lemDefinirFeito(l.id, virouFeito))) return
    await lemRecarregar()
    if (virouFeito && typeof uiToast === "function") {
        uiToast("Lembrete concluído", "ok", {
            acao: "Desfazer", duracao: 5000,
            aoClicar: async () => { await lemDefinirFeito(l.id, false); lemRecarregar() }
        })
    }
}

async function lemAdiar(l) {
    const base = l.dia > hojeISO() ? l.dia : hojeISO()
    const novo = somarDias(base, 1)
    const { error } = await sb.from("lembretes").update({ dia: novo }).eq("id", l.id)
    if (error) { mostrarMsg($("lem-msg"), "Não foi possível adiar.", "erro"); return }
    lemAlertados.delete(l.id)
    await lemRecarregar()
    if (typeof uiToast === "function") uiToast("Adiado para " + lemRotulo(novo), "ok")
}

async function lemApagar(l) {
    const { error } = await sb.from("lembretes").delete().eq("id", l.id)
    if (error) { mostrarMsg($("lem-msg"), "Não foi possível apagar o lembrete.", "erro"); return }
    await lemRecarregar()
    if (typeof uiDesfazer === "function") {
        uiDesfazer("Lembrete apagado", "lembretes",
            { titulo: l.titulo, observacao: l.observacao, dia: l.dia, hora: l.hora, feito_em: l.feito_em },
            lemRecarregar)
    }
}

// ---------- Janela: abrir, salvar ----------
function abrirModalLembrete(l) {
    lemEditando = l || null
    $("lem-form").reset()
    mostrarMsg($("lem-f-msg"), "")
    $("lem-f-cab").textContent = l ? "Editar lembrete" : "Novo lembrete"
    $("lem-f-titulo").value = l ? l.titulo : ""
    $("lem-f-dia").value = l ? l.dia : (lemSel || hojeISO())
    $("lem-f-hora").value = l && l.hora ? l.hora.slice(0, 5) : ""
    $("lem-f-obs").value = l && l.observacao ? l.observacao : ""
    lemModal.style.display = "flex"
    $("lem-f-titulo").focus()
}

function fecharModalLembrete() {
    lemModal.style.display = "none"
    lemEditando = null
}

$("lem-form").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("lem-f-msg")
    const botao = $("lem-f-salvar")
    const titulo = $("lem-f-titulo").value.trim()
    const dia = $("lem-f-dia").value
    const hora = $("lem-f-hora").value
    const obs = $("lem-f-obs").value.trim()

    if (!titulo) { mostrarMsg(msg, "Escreva o que quer lembrar.", "erro"); return }
    if (!dia) { mostrarMsg(msg, "Escolha o dia.", "erro"); return }

    const linha = { titulo, observacao: obs || null, dia, hora: hora || null }

    botao.disabled = true
    const r = lemEditando
        ? await sb.from("lembretes").update(linha).eq("id", lemEditando.id)
        : await sb.from("lembretes").insert(linha)
    botao.disabled = false

    if (r.error) {
        mostrarMsg(msg, r.error.message && r.error.message.includes("Limite")
            ? r.error.message : "Não foi possível salvar o lembrete.", "erro")
        return
    }
    if (lemEditando) lemAlertados.delete(lemEditando.id)
    fecharModalLembrete()
    lemMes = mesIni(dia)
    if (lemSel) lemSel = dia
    lemDefinirModo("lembretes")
    if (typeof uiToast === "function") uiToast("Lembrete salvo", "ok")
})

$("lem-novo").addEventListener("click", () => abrirModalLembrete(null))
$("lem-f-cancelar").addEventListener("click", fecharModalLembrete)
lemModal.addEventListener("click", (e) => { if (e.target === lemModal) fecharModalLembrete() })
$("lem-ver-prox").addEventListener("click", () => { lemSel = ""; carregarLembretes() })
$("lem-ant").addEventListener("click", () => { lemMes = somarMeses(lemMes, -1); lemSel = ""; carregarLembretes() })
$("lem-prox").addEventListener("click", () => { lemMes = somarMeses(lemMes, 1); lemSel = ""; carregarLembretes() })

// ============================================================
// AVISOS: selo na aba, resumo ao abrir e aviso na hora
// ============================================================
function lemAtualizarSelo(n) {
    const botao = $("aba-bloco")
    if (!botao) return
    let selo = botao.querySelector(".lem-badge")
    if (!n) { if (selo) selo.remove(); return }
    if (!selo) {
        selo = document.createElement("span")
        selo.className = "lem-badge"
        botao.appendChild(selo)
    }
    selo.textContent = n > 99 ? "99+" : String(n)
    selo.setAttribute("aria-label", n + " lembretes pendentes")
}

function lemAbrirPelaNotificacao() {
    mostrarAbaApp("bloco")
    lemSel = ""
    lemMes = mesIni(hojeISO())
    lemDefinirModo("lembretes")
}

async function lemMarcarFeitoPorId(id) {
    if (await lemDefinirFeito(id, true)) lemRecarregar()
}

async function lemAtualizarResumo(avisar) {
    if (!lemAtivo) return
    const hoje = hojeISO()
    const [ra, rh] = await Promise.all([
        sb.from("lembretes").select("id", { count: "exact", head: true }).is("feito_em", null).lt("dia", hoje),
        sb.from("lembretes").select("id, titulo, hora").is("feito_em", null).eq("dia", hoje)
            .order("hora", { nullsFirst: true }).limit(100)
    ])
    if (!lemAtivo || ra.error || rh.error) return

    const atrasados = ra.count || 0
    const doDia = rh.data || []
    lemDiaResumo = hoje
    lemHoje = doDia.filter(r => r.hora)
    lemAtualizarSelo(atrasados + doDia.length)

    if (avisar && !lemResumoAvisado) {
        lemResumoAvisado = true
        // o que já passou do horário entra no resumo e não repete como aviso
        const agora = lemHoraAgora()
        lemHoje.forEach(r => { if (r.hora.slice(0, 5) <= agora) lemAlertados.add(r.id) })

        const partes = []
        if (atrasados) partes.push(atrasados + (atrasados === 1 ? " atrasado" : " atrasados"))
        if (doDia.length) partes.push(doDia.length + (doDia.length === 1 ? " para hoje" : " para hoje"))
        if (partes.length && typeof uiToast === "function") {
            uiToast("Lembretes: " + partes.join(" · "), "ok", {
                acao: "Ver", duracao: 9000, aoClicar: lemAbrirPelaNotificacao
            })
        }
    } else {
        lemVerificarHora()
    }
}

// Avisa, com o app aberto, quando chega a hora de um lembrete de hoje
function lemVerificarHora() {
    if (!lemAtivo || document.hidden || typeof uiToast !== "function") return
    const agora = lemHoraAgora()
    lemHoje.forEach(r => {
        if (lemAlertados.has(r.id) || r.hora.slice(0, 5) > agora) return
        lemAlertados.add(r.id)
        try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]) } catch (e) {}
        uiToast("Agora · " + r.hora.slice(0, 5) + " " + r.titulo, "ok", {
            acao: "Feito", duracao: 20000, aoClicar: () => lemMarcarFeitoPorId(r.id)
        })
    })
}

setInterval(() => {
    if (!lemAtivo || document.hidden) return
    if (lemDiaResumo && lemDiaResumo !== hojeISO()) lemAtualizarResumo(false) // virou o dia
    else lemVerificarHora()
}, 30000)

document.addEventListener("visibilitychange", () => {
    if (!document.hidden) lemAtualizarResumo(false)
})

// Zerar ao sair da conta
function limparLembretes() {
    lemAtivo = false
    lemResumoAvisado = false
    lemModo = "notas"
    lemSel = ""
    lemMes = mesIni(hojeISO())
    lemMarcas = {}
    lemHoje = []
    lemAlertados.clear()
    lemDiaResumo = ""
    lemToken++
    $("lem-lista").innerHTML = ""
    lemBloco.classList.remove("modo-lem")
    lemBtns.notas.classList.add("ativa")
    lemBtns.lembretes.classList.remove("ativa")
    lemAtualizarSelo(0)
    fecharModalLembrete()
}

// ============================================================
// LIGAÇÕES com funções que já existem (cada uma só se existir)
// ============================================================
;(function () {
    const aba = window.mostrarAbaApp
    if (typeof aba === "function") {
        window.mostrarAbaApp = function (nome) {
            const r = aba.apply(this, arguments)
            if (nome === "bloco" && lemModo === "lembretes") carregarLembretes()
            return r
        }
    }

    // O botão + flutuante, com Lembretes aberto, cria um lembrete (não uma nota)
    const abrirEd = window.abrirEditor
    if (typeof abrirEd === "function") {
        window.abrirEditor = function (nota) {
            if (lemModo === "lembretes" && !nota) { abrirModalLembrete(null); return }
            const r = abrirEd.apply(this, arguments)
            setTimeout(lemSincronizarBarra, 0)
            return r
        }
    }
    ;["voltarParaLista", "sairDoEditor"].forEach(nome => {
        const original = window[nome]
        if (typeof original !== "function") return
        window[nome] = function () {
            const r = original.apply(this, arguments)
            setTimeout(lemSincronizarBarra, 0)
            return r
        }
    })

    // Começa os avisos quando o app abre depois do login
    const iniciar = () => { lemAtivo = true; setTimeout(() => lemAtualizarResumo(true), 600) }
    const abrir = window.abrirApp
    if (typeof abrir === "function") {
        window.abrirApp = function () {
            const r = abrir.apply(this, arguments)
            iniciar()
            return r
        }
    }
    const telaApp = document.getElementById("tela-app")
    if (telaApp && telaApp.classList.contains("ativa")) iniciar()
})()
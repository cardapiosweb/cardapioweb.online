// ============================================================
// NOTAS — login, cadastro e recuperação de senha
// ============================================================
const SUPABASE_URL = "https://sdxuiutezbowtimasbai.supabase.co"
const SUPABASE_ANON_KEY = "sb_publishable_jWSpGChR8UNpMdsKMzLW4Q_Ac0k0P-k"

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

let modo = "entrar" // "entrar" | "criar"
let emRecuperacao = false // true enquanto a pessoa define a nova senha

const $ = (id) => document.getElementById(id)

function mostrarTela(id) {
    document.querySelectorAll(".tela").forEach(t => t.classList.remove("ativa"))
    $(id).classList.add("ativa")
}

function mostrarMsg(el, texto, tipo) {
    el.textContent = texto || ""
    el.className = "msg" + (tipo ? " " + tipo : "")
}

// Traduz os erros mais comuns sem expor detalhes técnicos.
function traduzirErro(erro) {
    const m = (erro && erro.message || "").toLowerCase()
    if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos."
    if (m.includes("already registered") || m.includes("already been registered")) return "Este e-mail já tem cadastro. Use a aba Entrar."
    if (m.includes("email not confirmed")) return "Confirme seu e-mail pelo link que enviamos antes de entrar."
    if (m.includes("password") && m.includes("characters")) return "A senha precisa ter pelo menos 8 caracteres."
    if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas. Aguarde um pouco e tente de novo."
    return "Não foi possível concluir. Tente novamente."
}

function emailValido(valor) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)
}

// ---------- Alternar entre Entrar e Criar conta ----------
function definirModo(novoModo) {
    modo = novoModo
    $("aba-entrar").classList.toggle("ativa", modo === "entrar")
    $("aba-criar").classList.toggle("ativa", modo === "criar")
    $("auth-botao").textContent = modo === "entrar" ? "Entrar" : "Criar conta"
    $("auth-senha").autocomplete = modo === "entrar" ? "current-password" : "new-password"
    $("btn-esqueci").style.display = modo === "entrar" ? "" : "none"
    mostrarMsg($("auth-msg"), "")
}

$("aba-entrar").addEventListener("click", () => definirModo("entrar"))
$("aba-criar").addEventListener("click", () => definirModo("criar"))

// ---------- Entrar / Criar conta ----------
$("form-auth").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("auth-msg")
    const botao = $("auth-botao")
    const email = $("auth-email").value.trim()
    const senha = $("auth-senha").value

    if (!emailValido(email)) { mostrarMsg(msg, "Digite um e-mail válido.", "erro"); return }
    if (!senha) { mostrarMsg(msg, "Digite a senha.", "erro"); return }
    if (modo === "criar" && senha.length < 8) { mostrarMsg(msg, "A senha precisa ter pelo menos 8 caracteres.", "erro"); return }

    botao.disabled = true
    mostrarMsg(msg, "")

    if (modo === "entrar") {
        const { error } = await sb.auth.signInWithPassword({ email, password: senha })
        if (error) mostrarMsg(msg, traduzirErro(error), "erro")
        // sucesso: o onAuthStateChange abaixo troca a tela
    } else {
        const { data, error } = await sb.auth.signUp({
            email,
            password: senha,
            options: { emailRedirectTo: window.location.origin + "/notas/" }
        })
        if (error) {
            mostrarMsg(msg, traduzirErro(error), "erro")
        } else if (!data.session) {
            // confirmação de e-mail ligada: ainda não há sessão
            mostrarMsg(msg, "Enviamos um e-mail de confirmação. Abra o link para ativar a conta.", "ok")
        }
    }

    botao.disabled = false
})

// ---------- Esqueci minha senha ----------
$("btn-esqueci").addEventListener("click", async () => {
    const msg = $("auth-msg")
    const email = $("auth-email").value.trim()
    if (!emailValido(email)) { mostrarMsg(msg, "Digite seu e-mail acima e toque de novo.", "erro"); return }

    await sb.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + "/notas/" })
    // Mesma resposta exista ou não o cadastro, para não revelar quem tem conta.
    mostrarMsg(msg, "Se esse e-mail tiver cadastro, enviamos um link para criar uma nova senha.", "ok")
})

// ---------- Nova senha (depois do link do e-mail) ----------
$("form-nova-senha").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("nova-senha-msg")
    const botao = $("nova-senha-botao")
    const senha = $("nova-senha").value

    if (senha.length < 8) { mostrarMsg(msg, "A senha precisa ter pelo menos 8 caracteres.", "erro"); return }

    botao.disabled = true
    const { error } = await sb.auth.updateUser({ password: senha })
    botao.disabled = false

    if (error) { mostrarMsg(msg, traduzirErro(error), "erro"); return }

    emRecuperacao = false
    const { data } = await sb.auth.getSession()
    if (data.session) abrirApp(data.session)
})

// ---------- Sair ----------
$("btn-sair").addEventListener("click", async () => {
    await sb.auth.signOut()
    lugares = []
    renderLugares()
    limparMetas()
    limparDias()
    limparCarteira()
})

// ---------- App ----------
function abrirApp(sessao) {
    $("app-email").textContent = sessao.user.email
    mostrarTela("tela-app")
    // setTimeout: o abrirApp roda dentro do onAuthStateChange, e chamar o
    // Supabase direto dali pode travar. Adiar um instante resolve.
    setTimeout(carregarLugares, 0)
}

// ---------- Estado da sessão ----------
// Importante: dentro deste callback não se chama outras funções do
// Supabase com await (pode travar). Aqui só se troca a tela.
sb.auth.onAuthStateChange((evento, sessao) => {
    if (evento === "PASSWORD_RECOVERY") {
        emRecuperacao = true
        mostrarTela("tela-nova-senha")
        return
    }
    if (emRecuperacao) return

    if (sessao) {
        abrirApp(sessao)
    } else {
        mostrarTela("tela-auth")
    }
})

definirModo("entrar")


// ============================================================
// LUGARES
// ============================================================
let lugares = []
let gpsAtual = null // { lat, lng, precisao } quando a pessoa usou a localização

// Limpa da barra o erro de links de e-mail antigos (ex: #error=access_denied...)
if (window.location.hash.includes("error=")) {
    history.replaceState(null, "", window.location.pathname + window.location.search)
}

function textoNormalizado(t) {
    return (t || "").toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}

function hojeISO() {
    const d = new Date()
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
}

function formatarData(iso) {
    const [a, m, d] = iso.split("-")
    return d + "/" + m + "/" + a
}

function consultaMaps(l) {
    if (l.lat != null && l.lng != null) return l.lat + "," + l.lng
    return l.endereco || l.nome
}

function urlAbrirMaps(l) {
    if (l.link_maps && /^https:\/\//i.test(l.link_maps)) return l.link_maps
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(consultaMaps(l))
}

function urlMapaEmbutido(l) {
    return "https://maps.google.com/maps?q=" + encodeURIComponent(consultaMaps(l)) + "&output=embed"
}

async function carregarLugares() {
    mostrarMsg($("lugares-msg"), "")
    const { data, error } = await sb.from("lugares").select("*")
        .order("favorito", { ascending: false })
        .order("created_at", { ascending: false })
    if (error) { mostrarMsg($("lugares-msg"), "Não foi possível carregar seus lugares.", "erro"); return }
    lugares = data || []
    atualizarFiltroEtiquetas()
    renderLugares()
}

function atualizarFiltroEtiquetas() {
    const select = $("lugares-filtro-etiqueta")
    const atual = select.value
    const etiquetas = [...new Set(lugares.map(l => l.etiqueta).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "pt-BR"))

    select.innerHTML = ""
    const todas = document.createElement("option")
    todas.value = ""
    todas.textContent = "Todas as etiquetas"
    select.appendChild(todas)
    etiquetas.forEach(e => {
        const op = document.createElement("option")
        op.value = e
        op.textContent = e
        select.appendChild(op)
    })
    select.value = etiquetas.includes(atual) ? atual : ""
}

function criarBotao(texto, aoClicar) {
    const b = document.createElement("button")
    b.type = "button"
    b.textContent = texto
    b.addEventListener("click", aoClicar)
    return b
}

function criarCartaoLugar(l) {
    const card = document.createElement("div")
    card.className = "lugar"

    const titulo = document.createElement("h3")
    titulo.textContent = (l.favorito ? "★ " : "") + l.nome
    card.appendChild(titulo)

    const partes = []
    if (l.endereco) partes.push(l.endereco)
    else if (l.lat != null) partes.push("Localização salva pelo GPS")
    if (l.visitado_em) partes.push("Visitado em " + formatarData(l.visitado_em))
    if (partes.length) {
        const meta = document.createElement("p")
        meta.className = "meta"
        meta.textContent = partes.join(" · ")
        card.appendChild(meta)
    }

    if (l.etiqueta) {
        const tag = document.createElement("span")
        tag.className = "etiqueta"
        tag.textContent = l.etiqueta
        card.appendChild(tag)
    }

    if (l.observacao) {
        const obs = document.createElement("p")
        obs.className = "meta"
        obs.textContent = l.observacao
        card.appendChild(obs)
    }

    const acoes = document.createElement("div")
    acoes.className = "acoes"

    const abrir = document.createElement("a")
    abrir.href = urlAbrirMaps(l)
    abrir.target = "_blank"
    abrir.rel = "noopener noreferrer"
    abrir.textContent = "Abrir no Maps"
    acoes.appendChild(abrir)

    let mapa = null
    const botaoMapa = criarBotao("Ver no mapa", () => {
        if (mapa) {
            mapa.remove()
            mapa = null
            botaoMapa.textContent = "Ver no mapa"
            return
        }
        mapa = document.createElement("iframe")
        mapa.src = urlMapaEmbutido(l)
        mapa.loading = "lazy"
        mapa.title = "Mapa de " + l.nome
        card.appendChild(mapa)
        botaoMapa.textContent = "Esconder mapa"
    })
    acoes.appendChild(botaoMapa)

    acoes.appendChild(criarBotao(l.favorito ? "Desfavoritar" : "Favoritar", async () => {
        const { error } = await sb.from("lugares").update({ favorito: !l.favorito }).eq("id", l.id)
        if (error) { mostrarMsg($("lugares-msg"), "Não foi possível atualizar.", "erro"); return }
        await carregarLugares()
    }))

    acoes.appendChild(criarBotao("Apagar", async () => {
        if (!confirm("Apagar este lugar? Essa ação não pode ser desfeita.")) return
        const { error } = await sb.from("lugares").delete().eq("id", l.id)
        if (error) { mostrarMsg($("lugares-msg"), "Não foi possível apagar.", "erro"); return }
        await carregarLugares()
    }))

    card.appendChild(acoes)
    return card
}

function renderLugares() {
    const lista = $("lugares-lista")
    lista.innerHTML = ""

    const termo = textoNormalizado($("lugares-busca").value.trim())
    const etiqueta = $("lugares-filtro-etiqueta").value

    const visiveis = lugares.filter(l => {
        if (etiqueta && l.etiqueta !== etiqueta) return false
        if (!termo) return true
        return textoNormalizado([l.nome, l.endereco, l.etiqueta, l.observacao].join(" ")).includes(termo)
    })

    if (!visiveis.length) {
        const p = document.createElement("p")
        p.className = "sub"
        p.textContent = lugares.length
            ? "Nenhum lugar encontrado."
            : "Você ainda não salvou nenhum lugar. Toque em “+ Novo lugar”."
        lista.appendChild(p)
        return
    }

    visiveis.forEach(l => lista.appendChild(criarCartaoLugar(l)))
}

$("lugares-busca").addEventListener("input", renderLugares)
$("lugares-filtro-etiqueta").addEventListener("change", renderLugares)

// ---------- Modal: novo lugar ----------
function abrirModalLugar() {
    $("form-lugar").reset()
    gpsAtual = null
    mostrarMsg($("gps-msg"), "")
    mostrarMsg($("lugar-msg"), "")
    $("modal-lugar").style.display = "flex"
    $("lugar-nome").focus()
}

function fecharModalLugar() {
    $("modal-lugar").style.display = "none"
}

$("btn-novo-lugar").addEventListener("click", abrirModalLugar)
$("lugar-cancelar").addEventListener("click", fecharModalLugar)
$("modal-lugar").addEventListener("click", (e) => {
    if (e.target === $("modal-lugar")) fecharModalLugar()
})

// Converte coordenadas em endereço escrito (OpenStreetMap/Nominatim, gratuito,
// com limite de uso). Se falhar, o lugar é salvo só com as coordenadas.
async function enderecoPorCoordenadas(lat, lng) {
    try {
        const r = await fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=pt-BR&lat=" + lat + "&lon=" + lng)
        if (!r.ok) return null
        const j = await r.json()
        return (j.display_name || "").slice(0, 300) || null
    } catch (erro) {
        return null
    }
}

$("btn-gps").addEventListener("click", () => {
    const msg = $("gps-msg")
    if (!navigator.geolocation) {
        mostrarMsg(msg, "Seu navegador não permite usar a localização. Digite o endereço.", "erro")
        return
    }
    mostrarMsg(msg, "Buscando sua localização...")

    navigator.geolocation.getCurrentPosition(
        async (pos) => {
            gpsAtual = { lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: pos.coords.accuracy }
            mostrarMsg(msg, "Localização capturada (precisão de cerca de " + Math.round(gpsAtual.precisao) + " m).", "ok")
            if (!$("lugar-visitado").value) $("lugar-visitado").value = hojeISO()
            if (!$("lugar-endereco").value.trim()) {
                const endereco = await enderecoPorCoordenadas(gpsAtual.lat, gpsAtual.lng)
                if (endereco && !$("lugar-endereco").value.trim()) $("lugar-endereco").value = endereco
            }
        },
        (erro) => {
            mostrarMsg(msg, erro.code === 1
                ? "Permissão de localização negada. Digite o endereço ou cole o link do Maps."
                : "Não foi possível obter a localização. Tente de novo ou digite o endereço.", "erro")
        },
        { enableHighAccuracy: true, timeout: 10000 }
    )
})

$("form-lugar").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("lugar-msg")
    const botao = $("lugar-salvar")

    const nome = $("lugar-nome").value.trim()
    const endereco = $("lugar-endereco").value.trim()
    const link = $("lugar-link").value.trim()

    if (!nome) { mostrarMsg(msg, "Dê um nome ao lugar.", "erro"); return }
    if (link && !/^https:\/\//i.test(link)) { mostrarMsg(msg, "O link do Maps precisa começar com https://", "erro"); return }
    if (!endereco && !link && !gpsAtual) {
        mostrarMsg(msg, "Informe o endereço, cole o link do Maps ou use sua localização.", "erro")
        return
    }

    const novo = {
        nome,
        endereco: endereco || null,
        link_maps: link || null,
        lat: gpsAtual ? gpsAtual.lat : null,
        lng: gpsAtual ? gpsAtual.lng : null,
        precisao_m: gpsAtual ? Math.round(gpsAtual.precisao) : null,
        etiqueta: $("lugar-etiqueta").value.trim() || null,
        observacao: $("lugar-observacao").value.trim() || null,
        visitado_em: $("lugar-visitado").value || null,
        favorito: $("lugar-favorito").checked
    }

    botao.disabled = true
    const { error } = await sb.from("lugares").insert(novo)
    botao.disabled = false

    if (error) { mostrarMsg(msg, "Não foi possível salvar. Confira os campos e tente de novo.", "erro"); return }

    fecharModalLugar()
    await carregarLugares()
})


// ============================================================
// METAS (caixinhas)
// ============================================================
let metas = []
let metaAberta = null // { resumo, caixinhas }

const MODELOS_PRONTOS = {
    "52":  { nome: "Desafio das 52 semanas",    total: "1378", qtd: 52,  modelo: "crescente" },
    "100": { nome: "Desafio dos 100 envelopes", total: "5050", qtd: 100, modelo: "crescente" },
    "30":  { nome: "Desafio de 30 dias",        total: "465",  qtd: 30,  modelo: "crescente" }
}

function formatarReais(centavos) {
    return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

// Aceita "1000", "1.000", "1000,50", "1.000,50", "R$ 1.000,50"
function lerReaisEmCentavos(texto) {
    let t = (texto || "").replace(/[R$\s]/g, "")
    if (!t) return null
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".")
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "")
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
    return Math.round(parseFloat(t) * 100)
}

// Mesma regra da função criar_meta do banco (só para a prévia na tela;
// quem manda de verdade é o banco).
function calcularCaixinhas(totalCentavos, qtd, modelo) {
    const valores = []
    if (modelo === "iguais") {
        const base = Math.floor(totalCentavos / qtd)
        const resto = totalCentavos % qtd
        for (let g = 1; g <= qtd; g++) valores.push(base + (g <= resto ? 1 : 0))
    } else {
        const soma = qtd * (qtd + 1) / 2
        for (let g = 1; g <= qtd; g++) {
            valores.push(
                Math.round(totalCentavos * (g * (g + 1) / 2) / soma)
                - Math.round(totalCentavos * ((g - 1) * g / 2) / soma)
            )
        }
    }
    return valores
}

function percentual(guardado, total) {
    return total > 0 ? Math.min(100, Math.floor(guardado * 100 / total)) : 0
}

function limparMetas() {
    metas = []
    metaAberta = null
    $("metas-visao-detalhe").style.display = "none"
    $("metas-visao-lista").style.display = ""
    $("metas-lista").innerHTML = ""
    mostrarAbaApp("lugares")
}

// ---------- Abas Lugares / Metas / Dia a dia / Carteira ----------
function mostrarAbaApp(aba) {
    $("aba-lugares").classList.toggle("ativa", aba === "lugares")
    $("aba-metas").classList.toggle("ativa", aba === "metas")
    $("aba-dias").classList.toggle("ativa", aba === "dias")
    $("aba-carteira").classList.toggle("ativa", aba === "carteira")
    $("painel-lugares").style.display = aba === "lugares" ? "" : "none"
    $("painel-metas").style.display = aba === "metas" ? "" : "none"
    $("painel-dias").style.display = aba === "dias" ? "" : "none"
    $("painel-carteira").style.display = aba === "carteira" ? "" : "none"
    if (aba === "metas" && !metaAberta) carregarMetas()
    if (aba === "dias") carregarDias(true)
    if (aba === "carteira") carregarCarteira(true)
}

$("aba-lugares").addEventListener("click", () => mostrarAbaApp("lugares"))
$("aba-metas").addEventListener("click", () => mostrarAbaApp("metas"))
$("aba-dias").addEventListener("click", () => mostrarAbaApp("dias"))
$("aba-carteira").addEventListener("click", () => mostrarAbaApp("carteira"))

// ---------- Lista ----------
async function carregarMetas() {
    mostrarMsg($("metas-msg"), "")
    const { data, error } = await sb.from("metas_resumo").select("*")
        .order("created_at", { ascending: false })
    if (error) { mostrarMsg($("metas-msg"), "Não foi possível carregar suas metas.", "erro"); return }
    metas = data || []
    renderMetas()
}

function renderMetas() {
    const lista = $("metas-lista")
    lista.innerHTML = ""

    if (!metas.length) {
        const p = document.createElement("p")
        p.className = "sub"
        p.textContent = "Você ainda não criou nenhuma meta. Toque em “+ Nova meta”."
        lista.appendChild(p)
        return
    }

    metas.forEach(m => {
        const item = document.createElement("div")
        item.className = "meta-item"

        const titulo = document.createElement("h3")
        titulo.textContent = m.nome
        item.appendChild(titulo)

        const pct = percentual(Number(m.guardado_centavos), Number(m.valor_total_centavos))
        const resumo = document.createElement("p")
        resumo.className = "meta"
        resumo.textContent = formatarReais(Number(m.guardado_centavos)) + " de "
            + formatarReais(Number(m.valor_total_centavos)) + " (" + pct + "%) · "
            + m.marcadas + " de " + m.qtd_caixinhas + " caixinhas"
        item.appendChild(resumo)

        const prog = document.createElement("div")
        prog.className = "prog"
        const barra = document.createElement("div")
        barra.style.width = pct + "%"
        prog.appendChild(barra)
        item.appendChild(prog)

        item.appendChild(criarBotao("Abrir", () => abrirMeta(m.id)))
        lista.appendChild(item)
    })
}

// ---------- Detalhe ----------
async function abrirMeta(id) {
    const { data, error } = await sb.from("caixinhas")
        .select("id, numero, valor_centavos, marcada_em")
        .eq("meta_id", id)
        .order("numero")
    if (error) { mostrarMsg($("metas-msg"), "Não foi possível abrir a meta.", "erro"); return }

    const resumo = metas.find(m => m.id === id)
    if (!resumo) return
    metaAberta = { resumo, caixinhas: data || [] }

    $("metas-visao-lista").style.display = "none"
    $("metas-visao-detalhe").style.display = ""
    mostrarMsg($("meta-msg"), "")
    renderDetalheMeta()
}

function renderDetalheMeta() {
    if (!metaAberta) return
    const { resumo, caixinhas } = metaAberta

    const marcadas = caixinhas.filter(c => c.marcada_em)
    const guardado = marcadas.reduce((s, c) => s + Number(c.valor_centavos), 0)
    const total = Number(resumo.valor_total_centavos)
    const pct = percentual(guardado, total)

    $("meta-titulo").textContent = resumo.nome
    $("meta-resumo").textContent = formatarReais(guardado) + " de " + formatarReais(total)
        + " (" + pct + "%) · " + marcadas.length + " de " + caixinhas.length + " caixinhas"
        + (marcadas.length === caixinhas.length && caixinhas.length > 0 ? " · Meta concluída!" : "")
    $("meta-barra").style.width = pct + "%"

    const grade = $("meta-grade")
    grade.innerHTML = ""
    caixinhas.forEach(c => {
        const b = document.createElement("button")
        b.type = "button"
        b.className = "caixinha" + (c.marcada_em ? " marcada" : "")

        const num = document.createElement("strong")
        num.textContent = "#" + c.numero
        b.appendChild(num)

        const valor = document.createElement("span")
        valor.textContent = formatarReais(Number(c.valor_centavos))
        b.appendChild(valor)

        if (c.marcada_em) {
            const data = document.createElement("div")
            data.textContent = formatarData(c.marcada_em).slice(0, 5)
            b.appendChild(data)
        }

        b.addEventListener("click", () => alternarCaixinha(c))
        grade.appendChild(b)
    })
}

async function alternarCaixinha(c) {
    let novo = null
    if (c.marcada_em) {
        if (!confirm("Desmarcar a caixinha #" + c.numero + "?")) return
    } else {
        novo = hojeISO()
    }

    const { error } = await sb.from("caixinhas").update({ marcada_em: novo }).eq("id", c.id)
    if (error) { mostrarMsg($("meta-msg"), "Não foi possível atualizar a caixinha.", "erro"); return }

    mostrarMsg($("meta-msg"), "")
    c.marcada_em = novo
    renderDetalheMeta()
}

async function voltarParaMetas() {
    metaAberta = null
    $("metas-visao-detalhe").style.display = "none"
    $("metas-visao-lista").style.display = ""
    await carregarMetas()
}

$("btn-voltar-metas").addEventListener("click", voltarParaMetas)

$("btn-apagar-meta").addEventListener("click", async () => {
    if (!metaAberta) return
    if (!confirm("Apagar esta meta e todo o histórico das caixinhas? Essa ação não pode ser desfeita.")) return
    const { error } = await sb.from("metas").delete().eq("id", metaAberta.resumo.id)
    if (error) { mostrarMsg($("meta-msg"), "Não foi possível apagar a meta.", "erro"); return }
    await voltarParaMetas()
})

// ---------- Nova meta ----------
function atualizarPreviaMeta() {
    const total = lerReaisEmCentavos($("meta-total").value)
    const qtd = parseInt($("meta-qtd").value, 10)
    const modelo = $("meta-modelo").value
    const previa = $("meta-previa")

    if (!total || !qtd || qtd < 2 || qtd > 500) { previa.textContent = ""; return }
    const minimo = modelo === "crescente" ? qtd * (qtd + 1) / 2 : qtd
    if (total < minimo) { previa.textContent = "O valor total é pequeno demais para essa quantidade."; return }

    const v = calcularCaixinhas(total, qtd, modelo)
    previa.textContent = modelo === "iguais"
        ? "Cada caixinha: cerca de " + formatarReais(v[0]) + "."
        : "Da primeira (" + formatarReais(v[0]) + ") até a última (" + formatarReais(v[v.length - 1]) + ")."
}

;["meta-total", "meta-qtd", "meta-modelo"].forEach(id => {
    $(id).addEventListener("input", atualizarPreviaMeta)
})

function abrirModalMeta() {
    $("form-meta").reset()
    mostrarMsg($("meta-form-msg"), "")
    $("meta-previa").textContent = ""
    $("modal-meta").style.display = "flex"
    $("meta-nome").focus()
}

function fecharModalMeta() {
    $("modal-meta").style.display = "none"
}

$("btn-nova-meta").addEventListener("click", abrirModalMeta)
$("meta-cancelar").addEventListener("click", fecharModalMeta)
$("modal-meta").addEventListener("click", (e) => {
    if (e.target === $("modal-meta")) fecharModalMeta()
})

document.querySelectorAll(".modelos button").forEach(btn => {
    btn.addEventListener("click", () => {
        const m = MODELOS_PRONTOS[btn.dataset.modelo]
        if (!m) return
        $("meta-nome").value = m.nome
        $("meta-total").value = m.total
        $("meta-qtd").value = m.qtd
        $("meta-modelo").value = m.modelo
        atualizarPreviaMeta()
    })
})

$("form-meta").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("meta-form-msg")
    const botao = $("meta-salvar")

    const nome = $("meta-nome").value.trim()
    const total = lerReaisEmCentavos($("meta-total").value)
    const qtd = parseInt($("meta-qtd").value, 10)
    const modelo = $("meta-modelo").value

    if (!nome) { mostrarMsg(msg, "Dê um nome à meta.", "erro"); return }
    if (!total || total <= 0) { mostrarMsg(msg, "Informe o valor total, por exemplo 1000 ou 1.000,50.", "erro"); return }
    if (total > 1000000000) { mostrarMsg(msg, "O valor total é grande demais.", "erro"); return }
    if (!qtd || qtd < 2 || qtd > 500) { mostrarMsg(msg, "A quantidade de caixinhas deve ficar entre 2 e 500.", "erro"); return }
    const minimo = modelo === "crescente" ? qtd * (qtd + 1) / 2 : qtd
    if (total < minimo) { mostrarMsg(msg, "O valor total é pequeno demais para essa quantidade de caixinhas.", "erro"); return }

    botao.disabled = true
    const { data, error } = await sb.rpc("criar_meta", {
        p_nome: nome,
        p_total_centavos: total,
        p_qtd: qtd,
        p_modelo: modelo
    })
    botao.disabled = false

    if (error) { mostrarMsg(msg, "Não foi possível criar a meta. Tente de novo.", "erro"); return }

    fecharModalMeta()
    await carregarMetas()
    await abrirMeta(data)
})


// ============================================================
// DIA A DIA (linha do tempo)
// ============================================================
const ITENS_POR_PAGINA = 60
let itensDias = []

function limparDias() {
    itensDias = []
    $("dias-lista").innerHTML = ""
    $("btn-mais-dias").style.display = "none"
    mostrarMsg($("dias-msg"), "")
}

async function carregarDias(reiniciar) {
    if (reiniciar) itensDias = []
    mostrarMsg($("dias-msg"), "")
    $("btn-mais-dias").disabled = true

    const ini = itensDias.length
    const { data, error } = await sb.from("linha_do_tempo").select("*")
        .order("dia", { ascending: false })
        .order("tipo")
        .order("hora")
        .order("criado_em")
        .order("item_id")
        .range(ini, ini + ITENS_POR_PAGINA - 1)

    $("btn-mais-dias").disabled = false
    if (error) { mostrarMsg($("dias-msg"), "Não foi possível carregar o dia a dia.", "erro"); return }

    const novos = data || []
    itensDias = itensDias.concat(novos)
    $("btn-mais-dias").style.display = novos.length === ITENS_POR_PAGINA ? "" : "none"
    renderDias()
}

function rotuloDia(iso) {
    const d = new Date(iso + "T12:00:00")
    let txt = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })
    txt = txt.charAt(0).toUpperCase() + txt.slice(1)
    return iso === hojeISO() ? "Hoje · " + txt : txt
}

async function abrirMetaDaLinha(id) {
    mostrarAbaApp("metas")
    await carregarMetas()
    await abrirMeta(id)
}

function abrirCarteiraDaLinha(dia) {
    mesAtual = mesIni(dia)
    mostrarAbaApp("carteira")
}

function criarItemDia(it) {
    const linha = document.createElement("div")
    linha.className = "dia-item"

    const ico = document.createElement("span")
    ico.className = "dia-ico"
    if (it.tipo === "lugar") ico.textContent = "📍"
    else if (it.tipo === "nota") ico.textContent = "📝"
    else if (it.tipo === "lancamento") ico.textContent = it.detalhe === "entrada" ? "💰" : "💸"
    else ico.textContent = "📦"
    linha.appendChild(ico)

    const corpo = document.createElement("div")
    corpo.className = "dia-corpo"

    if (it.tipo === "nota") {
        if (it.hora) {
            const h = document.createElement("strong")
            h.textContent = it.hora.slice(0, 5)
            corpo.appendChild(h)
        }
        const texto = document.createElement("p")
        texto.className = "nota-texto"
        texto.textContent = it.detalhe
        corpo.appendChild(texto)
        corpo.appendChild(criarBotao("Editar", () => abrirModalNota(it)))
        corpo.appendChild(criarBotao("Apagar", () => apagarNota(it)))
    } else {
        const titulo = document.createElement("strong")
        titulo.textContent = it.titulo
        corpo.appendChild(titulo)

        if (it.tipo === "lugar") {
            if (it.detalhe) {
                const p = document.createElement("p")
                p.className = "meta"
                p.textContent = it.detalhe
                corpo.appendChild(p)
            }
            if (it.link && /^https?:\/\//i.test(it.link)) {
                const a = document.createElement("a")
                a.href = it.link
                a.target = "_blank"
                a.rel = "noopener noreferrer"
                a.textContent = "Abrir no mapa"
                corpo.appendChild(a)
            }
        } else if (it.tipo === "lancamento") {
            const entrada = it.detalhe === "entrada"
            const p = document.createElement("p")
            p.className = "meta"
            p.appendChild(document.createTextNode(entrada ? "Entrada: " : "Saída: "))
            const valor = document.createElement("span")
            valor.className = "lanc-valor " + (entrada ? "entrada" : "saida")
            valor.textContent = (entrada ? "+ " : "− ") + formatarReais(Number(it.valor_centavos))
            p.appendChild(valor)
            corpo.appendChild(p)
            corpo.appendChild(criarBotao("Abrir na carteira", () => abrirCarteiraDaLinha(it.dia)))
        } else {
            const n = Number(it.qtd)
            const p = document.createElement("p")
            p.className = "meta"
            p.textContent = n + (n === 1 ? " caixinha marcada: " : " caixinhas marcadas: ")
                + formatarReais(Number(it.valor_centavos))
            corpo.appendChild(p)
            corpo.appendChild(criarBotao("Abrir meta", () => abrirMetaDaLinha(it.meta_id)))
        }
    }

    linha.appendChild(corpo)
    return linha
}

function renderDias() {
    const lista = $("dias-lista")
    lista.innerHTML = ""

    if (!itensDias.length) {
        const p = document.createElement("p")
        p.className = "sub"
        p.textContent = "Nada por aqui ainda. Registre um lugar visitado ou marque uma caixinha."
        lista.appendChild(p)
        return
    }

    let grupo = null
    let diaAtual = null
    itensDias.forEach(it => {
        if (it.dia !== diaAtual) {
            diaAtual = it.dia
            grupo = document.createElement("div")
            grupo.className = "dia-grupo"
            const h = document.createElement("h3")
            h.textContent = rotuloDia(it.dia)
            grupo.appendChild(h)
            lista.appendChild(grupo)
        }
        grupo.appendChild(criarItemDia(it))
    })
}

$("btn-mais-dias").addEventListener("click", () => carregarDias(false))


// ============================================================
// NOTAS
// ============================================================
let notaEditando = null // id da nota em edição, ou null para nota nova

function horaAgora() {
    const d = new Date()
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0")
}

function abrirModalNota(it) {
    notaEditando = it ? it.item_id : null
    $("form-nota").reset()
    mostrarMsg($("nota-form-msg"), "")
    $("nota-modal-titulo").textContent = it ? "Editar nota" : "Nova nota"
    $("nota-dia").value = it ? it.dia : hojeISO()
    $("nota-hora").value = it ? (it.hora ? it.hora.slice(0, 5) : "") : horaAgora()
    $("nota-texto").value = it ? it.detalhe : ""
    $("modal-nota").style.display = "flex"
    $("nota-texto").focus()
}

function fecharModalNota() {
    $("modal-nota").style.display = "none"
    notaEditando = null
}

async function apagarNota(it) {
    if (!confirm("Apagar esta nota? Essa ação não pode ser desfeita.")) return
    const { error } = await sb.from("notas").delete().eq("id", it.item_id)
    if (error) { mostrarMsg($("dias-msg"), "Não foi possível apagar a nota.", "erro"); return }
    await carregarDias(true)
}

$("btn-nova-nota").addEventListener("click", () => abrirModalNota(null))
$("nota-cancelar").addEventListener("click", fecharModalNota)
$("modal-nota").addEventListener("click", (e) => {
    if (e.target === $("modal-nota")) fecharModalNota()
})

$("form-nota").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("nota-form-msg")
    const botao = $("nota-salvar")

    const dia = $("nota-dia").value
    const texto = $("nota-texto").value.trim()
    const hora = $("nota-hora").value || null

    if (!dia) { mostrarMsg(msg, "Escolha o dia da nota.", "erro"); return }
    if (!texto) { mostrarMsg(msg, "Escreva algo na nota.", "erro"); return }

    botao.disabled = true
    const { error } = notaEditando
        ? await sb.from("notas").update({ dia, texto, hora }).eq("id", notaEditando)
        : await sb.from("notas").insert({ dia, texto, hora })
    botao.disabled = false

    if (error) { mostrarMsg(msg, "Não foi possível salvar a nota. Tente de novo.", "erro"); return }

    fecharModalNota()
    await carregarDias(true)
})


// ============================================================
// CARTEIRA
// ============================================================
const LANC_POR_PAGINA = 50
let lancamentos = []
let lancEditando = null // id do lançamento em edição, ou null para novo

// Mês exibido na Carteira, sempre no formato "AAAA-MM-01"
function mesIni(iso) { return iso.slice(0, 7) + "-01" }

function somarMeses(iniISO, n) {
    const [a, m] = iniISO.split("-").map(Number)
    const d = new Date(a, m - 1 + n, 1)
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01"
}

function rotuloMes(iniISO) {
    return new Date(iniISO + "T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
}

let mesAtual = mesIni(hojeISO())

function atualizarNavMes() {
    $("mes-rotulo").textContent = rotuloMes(mesAtual)
    $("mes-proximo").disabled = mesAtual >= mesIni(hojeISO())
}

function limparCarteira() {
    lancamentos = []
    lancEditando = null
    mesAtual = mesIni(hojeISO())
    $("carteira-lista").innerHTML = ""
    $("btn-mais-lanc").style.display = "none"
    $("carteira-saldo").textContent = formatarReais(0)
    $("carteira-saldo").classList.remove("negativo")
    ;["mes-entradas", "mes-saidas", "mes-resultado"].forEach(id => { $(id).textContent = formatarReais(0) })
    mostrarMsg($("carteira-msg"), "")
}

// Saldo geral (todos os meses)
async function carregarSaldo() {
    const { data, error } = await sb.from("carteira_saldo").select("saldo_centavos").single()
    if (error || !data) { mostrarMsg($("carteira-msg"), "Não foi possível calcular o saldo.", "erro"); return }
    const saldo = Number(data.saldo_centavos)
    $("carteira-saldo").textContent = formatarReais(saldo)
    $("carteira-saldo").classList.toggle("negativo", saldo < 0)
}

// Totais do mês escolhido
async function carregarMes() {
    const mes = mesAtual
    const { data, error } = await sb.from("carteira_meses").select("*").eq("mes", mes).maybeSingle()
    if (mes !== mesAtual) return
    if (error) { mostrarMsg($("carteira-msg"), "Não foi possível calcular o mês.", "erro"); return }
    const entradas = data ? Number(data.entradas_centavos) : 0
    const saidas = data ? Number(data.saidas_centavos) : 0
    $("mes-entradas").textContent = formatarReais(entradas)
    $("mes-saidas").textContent = formatarReais(saidas)
    $("mes-resultado").textContent = formatarReais(entradas - saidas)
}

// Lista só do mês escolhido
async function carregarLancamentos(reiniciar) {
    if (reiniciar) lancamentos = []
    const mes = mesAtual
    $("btn-mais-lanc").disabled = true

    const ini = lancamentos.length
    const { data, error } = await sb.from("lancamentos")
        .select("id, tipo, valor_centavos, descricao, dia")
        .gte("dia", mes)
        .lt("dia", somarMeses(mes, 1))
        .order("dia", { ascending: false })
        .order("created_at", { ascending: false })
        .range(ini, ini + LANC_POR_PAGINA - 1)

    $("btn-mais-lanc").disabled = false
    if (mes !== mesAtual) return
    if (error) { mostrarMsg($("carteira-msg"), "Não foi possível carregar os lançamentos.", "erro"); return }

    const novos = data || []
    lancamentos = lancamentos.concat(novos)
    $("btn-mais-lanc").style.display = novos.length === LANC_POR_PAGINA ? "" : "none"
    renderLancamentos()
}

// Recarrega tudo junto: é o que mantém os totais sempre atuais.
async function carregarCarteira(reiniciar) {
    mostrarMsg($("carteira-msg"), "")
    atualizarNavMes()
    await Promise.all([carregarSaldo(), carregarMes(), carregarLancamentos(reiniciar)])
}

$("mes-anterior").addEventListener("click", () => {
    mesAtual = somarMeses(mesAtual, -1)
    carregarCarteira(true)
})

$("mes-proximo").addEventListener("click", () => {
    if (mesAtual >= mesIni(hojeISO())) return
    mesAtual = somarMeses(mesAtual, 1)
    carregarCarteira(true)
})

function renderLancamentos() {
    const lista = $("carteira-lista")
    lista.innerHTML = ""

    if (!lancamentos.length) {
        const p = document.createElement("p")
        p.className = "sub"
        p.textContent = "Nenhum lançamento ainda. Toque em “+ Entrada” ou “− Saída”."
        lista.appendChild(p)
        return
    }

    lancamentos.forEach(l => {
        const item = document.createElement("div")
        item.className = "lanc-item"

        const topo = document.createElement("div")
        topo.className = "lanc-topo"

        const desc = document.createElement("strong")
        desc.textContent = l.descricao
        topo.appendChild(desc)

        const valor = document.createElement("span")
        valor.className = "lanc-valor " + l.tipo
        valor.textContent = (l.tipo === "entrada" ? "+ " : "− ") + formatarReais(Number(l.valor_centavos))
        topo.appendChild(valor)
        item.appendChild(topo)

        const data = document.createElement("p")
        data.className = "meta"
        data.textContent = (l.tipo === "entrada" ? "Entrada" : "Saída") + " · " + formatarData(l.dia)
        item.appendChild(data)

        item.appendChild(criarBotao("Editar", () => abrirModalLanc(l.tipo, l)))
        item.appendChild(criarBotao("Apagar", () => apagarLancamento(l)))
        lista.appendChild(item)
    })
}

function abrirModalLanc(tipo, l) {
    lancEditando = l ? l.id : null
    $("form-lanc").reset()
    mostrarMsg($("lanc-form-msg"), "")
    $("lanc-modal-titulo").textContent = l ? "Editar lançamento" : (tipo === "entrada" ? "Nova entrada" : "Nova saída")
    $("lanc-tipo").value = tipo
    $("lanc-valor").value = l ? (Number(l.valor_centavos) / 100).toFixed(2).replace(".", ",") : ""
    $("lanc-desc").value = l ? l.descricao : ""
    $("lanc-dia").value = l ? l.dia : hojeISO()
    $("modal-lanc").style.display = "flex"
    $("lanc-valor").focus()
}

function fecharModalLanc() {
    $("modal-lanc").style.display = "none"
    lancEditando = null
}

async function apagarLancamento(l) {
    if (!confirm("Apagar “" + l.descricao + "”? Essa ação não pode ser desfeita.")) return
    const { error } = await sb.from("lancamentos").delete().eq("id", l.id)
    if (error) { mostrarMsg($("carteira-msg"), "Não foi possível apagar o lançamento.", "erro"); return }
    await carregarCarteira(true)
}

$("btn-entrada").addEventListener("click", () => abrirModalLanc("entrada", null))
$("btn-saida").addEventListener("click", () => abrirModalLanc("saida", null))
$("btn-mais-lanc").addEventListener("click", () => carregarLancamentos(false))
$("lanc-cancelar").addEventListener("click", fecharModalLanc)
$("modal-lanc").addEventListener("click", (e) => {
    if (e.target === $("modal-lanc")) fecharModalLanc()
})

$("form-lanc").addEventListener("submit", async (e) => {
    e.preventDefault()
    const msg = $("lanc-form-msg")
    const botao = $("lanc-salvar")

    const tipo = $("lanc-tipo").value
    const valor = lerReaisEmCentavos($("lanc-valor").value)
    const descricao = $("lanc-desc").value.trim() || (tipo === "entrada" ? "Entrada" : "Saída")
    const dia = $("lanc-dia").value

    if (!valor || valor <= 0) { mostrarMsg(msg, "Informe o valor, por exemplo 49,90.", "erro"); return }
    if (valor > 1000000000) { mostrarMsg(msg, "O valor é grande demais.", "erro"); return }
    if (!dia) { mostrarMsg(msg, "Escolha o dia.", "erro"); return }

    botao.disabled = true
    const campos = { tipo, valor_centavos: valor, descricao, dia }
    const { error } = lancEditando
        ? await sb.from("lancamentos").update(campos).eq("id", lancEditando)
        : await sb.from("lancamentos").insert(campos)
    botao.disabled = false

    if (error) { mostrarMsg(msg, "Não foi possível salvar. Tente de novo.", "erro"); return }

    fecharModalLanc()
    mesAtual = mesIni(dia)
    await carregarCarteira(true)
})
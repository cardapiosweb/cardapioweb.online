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
    appAberto = false
    lugares = []
    renderLugares()
    limparBloco()
    limparMetas()
    limparDias()
    limparCarteira()
    limparPonto()
})

// ---------- App ----------
let appAberto = false // vira true depois que o app abriu na aba inicial

function abrirApp(sessao) {
    $("app-email").textContent = sessao.user.email
    mostrarTela("tela-app")
    // setTimeout: o abrirApp roda dentro do onAuthStateChange, e chamar o
    // Supabase direto dali pode travar. Adiar um instante resolve.
    setTimeout(carregarLugares, 0)
    // Só na primeira abertura vai para o Dia a dia. Nos eventos seguintes de
    // sessão (renovação do token, por exemplo) não troca de aba, para não
    // tirar você de uma nota que está escrevendo.
    if (!appAberto) {
        appAberto = true
        setTimeout(() => mostrarAbaApp("dias"), 0)
    }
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
            : "Você ainda não salvou nenhum lugar. Toque no botão + para salvar o primeiro."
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

// ---------- Abas ----------
const ABAS_APP = ["lugares", "metas", "dias", "carteira", "bloco", "ponto"]

function mostrarAbaApp(aba) {
    if (aba !== "bloco" && anotacao) sairDoEditor()
    ABAS_APP.forEach(a => {
        $("aba-" + a).classList.toggle("ativa", a === aba)
        $("painel-" + a).style.display = a === aba ? "" : "none"
    })
    // o botão do menu fica marcado quando a aba aberta mora dentro dele
    $("aba-mais").classList.toggle("ativa", aba === "lugares")
    $("modal-mais").style.display = "none"
    if (aba === "metas" && !metaAberta) carregarMetas()
    if (aba === "dias") carregarDias()
    if (aba === "carteira") carregarCarteira(true)
    if (aba === "bloco" && !anotacao) carregarAnotacoes(true)
    if (aba === "ponto") carregarPonto()
}

$("aba-mais").addEventListener("click", () => { $("modal-mais").style.display = "flex" })
$("btn-sair").addEventListener("click", () => { $("modal-mais").style.display = "none" })
$("modal-mais").addEventListener("click", (e) => {
    if (e.target === $("modal-mais")) $("modal-mais").style.display = "none"
})
$("aba-ponto").addEventListener("click", () => mostrarAbaApp("ponto"))
$("aba-lugares").addEventListener("click", () => mostrarAbaApp("lugares"))
$("aba-metas").addEventListener("click", () => mostrarAbaApp("metas"))
$("aba-dias").addEventListener("click", () => mostrarAbaApp("dias"))
$("aba-carteira").addEventListener("click", () => mostrarAbaApp("carteira"))
$("aba-bloco").addEventListener("click", () => mostrarAbaApp("bloco"))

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
        p.textContent = "Você ainda não criou nenhuma meta. Toque no botão + para criar a primeira."
        lista.appendChild(p)
        return
    }

    metas.forEach(m => {
        const item = document.createElement("div")
        item.className = "meta-item"

        const guardado = Number(m.guardado_centavos)
        const total = Number(m.valor_total_centavos)
        item.appendChild(criarAnel(percentual(guardado, total), 64))

        const info = document.createElement("div")
        info.className = "meta-info"

        const titulo = document.createElement("h3")
        titulo.textContent = m.nome
        info.appendChild(titulo)

        const resumo = document.createElement("p")
        resumo.className = "meta"
        resumo.textContent = formatarReais(guardado) + " de " + formatarReais(total)
            + " · " + m.marcadas + " de " + m.qtd_caixinhas + " caixinhas"
        info.appendChild(resumo)
        item.appendChild(info)

        item.tabIndex = 0
        item.setAttribute("role", "button")
        item.addEventListener("click", () => abrirMeta(m.id))
        item.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirMeta(m.id) }
        })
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

function renderDetalheMeta(animarId) {
    if (!metaAberta) return
    const { resumo, caixinhas } = metaAberta

    const marcadas = caixinhas.filter(c => c.marcada_em)
    const guardado = marcadas.reduce((s, c) => s + Number(c.valor_centavos), 0)
    const total = Number(resumo.valor_total_centavos)
    const pct = percentual(guardado, total)
    const concluida = marcadas.length === caixinhas.length && caixinhas.length > 0

    $("meta-titulo").textContent = resumo.nome
    $("meta-resumo").textContent = formatarReais(guardado) + " de " + formatarReais(total)
        + " · " + marcadas.length + " de " + caixinhas.length + " caixinhas"
        + (concluida ? " · Meta concluída!" : "")

    const area = $("meta-anel")
    if (area.firstElementChild) atualizarAnel(area.firstElementChild, pct)
    else area.appendChild(criarAnel(pct, 132))

    const grade = $("meta-grade")
    grade.innerHTML = ""
    caixinhas.forEach(c => {
        const b = document.createElement("button")
        b.type = "button"
        b.className = "caixinha" + (c.marcada_em ? " marcada" : "")
        if (animarId && c.id === animarId && c.marcada_em) b.classList.add("pop-marcou")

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

    if (animarId && concluida) celebrar()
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
    if (novo && navigator.vibrate) navigator.vibrate(12)
    renderDetalheMeta(c.id)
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
    const tipoCss = it.tipo === "lancamento" ? it.detalhe : it.tipo // entrada | saida | nota | lugar | caixinhas
    linha.className = "dia-item tipo-" + tipoCss

    const ico = document.createElement("span")
    ico.className = "dia-ico"
    ico.innerHTML = ICONES[tipoCss] || ICONES.caixinhas
    linha.appendChild(ico)

    const corpo = document.createElement("div")
    corpo.className = "dia-corpo"

    if (it.tipo === "nota") {
        const cab = [it.hora ? it.hora.slice(0, 5) : "", it.titulo || ""].filter(Boolean).join(" · ")
        if (cab) {
            const h = document.createElement("strong")
            h.textContent = cab
            corpo.appendChild(h)
        }
        if (it.detalhe) {
            const texto = document.createElement("p")
            texto.className = "nota-texto"
            texto.textContent = it.detalhe.length > 280 ? it.detalhe.slice(0, 280) + "…" : it.detalhe
            corpo.appendChild(texto)
        }
        corpo.appendChild(criarBotao("Abrir", () => abrirNotaNoBloco(it.item_id)))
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
    $("nota-dia").value = it ? it.dia : diaAtual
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
    diaAtual = dia
    diaRecolhido = false
    await carregarDias()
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
    carDiaSel = ""
    carMarcas = {}
    carMarcasMes = ""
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
    const sel = carDiaSel
    let consulta = sb.from("lancamentos").select("id, tipo, valor_centavos, descricao, dia")
    consulta = sel
        ? consulta.eq("dia", sel)
        : consulta.gte("dia", mes).lt("dia", somarMeses(mes, 1))
    const { data, error } = await consulta
        .order("dia", { ascending: false })
        .order("created_at", { ascending: false })
        .range(ini, ini + LANC_POR_PAGINA - 1)

    $("btn-mais-lanc").disabled = false
    if (mes !== mesAtual || sel !== carDiaSel) return
    if (error) { mostrarMsg($("carteira-msg"), "Não foi possível carregar os lançamentos.", "erro"); return }

    const novos = data || []
    lancamentos = lancamentos.concat(novos)
    $("btn-mais-lanc").style.display = novos.length === LANC_POR_PAGINA ? "" : "none"
    renderLancamentos()
}

// Recarrega tudo junto: é o que mantém os totais sempre atuais.
async function carregarCarteira(reiniciar) {
    mostrarMsg($("carteira-msg"), "")
    if (carDiaSel && mesIni(carDiaSel) !== mesAtual) carDiaSel = ""
    if (carMarcasMes !== mesAtual) carMarcas = {}
    atualizarNavMes()
    atualizarFiltroCarteira()
    renderCarteiraCalendario()
    await Promise.all([carregarSaldo(), carregarMes(), carregarLancamentos(reiniciar), carregarMarcasCarteira()])
}

<<<<<<< HEAD
// ---------- Calendário da Carteira ----------
let carDiaSel = "" // dia escolhido no calendário ("" = mês todo)
let carMarcas = {} // dia -> { ent, sai }, só para os pontinhos
let carMarcasMes = ""
let carCalAberto = true // troque por false para abrir oculto, como no Dia a dia
let carCalToken = 0

// Busca só o dia e o tipo de cada lançamento do mês (nenhum valor é somado aqui)
async function carregarMarcasCarteira() {
    const mes = mesAtual
    const token = ++carCalToken
    const { data, error } = await sb.from("lancamentos").select("dia, tipo")
        .gte("dia", mes).lt("dia", somarMeses(mes, 1))
    if (token !== carCalToken || mes !== mesAtual || error) return

    const marcas = {}
    ;(data || []).forEach(r => {
        const m = marcas[r.dia] || (marcas[r.dia] = { ent: false, sai: false })
        if (r.tipo === "entrada") m.ent = true
        else m.sai = true
    })
    carMarcas = marcas
    carMarcasMes = mes
    renderCarteiraCalendario()
}

function renderCarteiraCalendario() {
    $("carteira-cal").style.display = carCalAberto ? "" : "none"
    $("carteira-cal-toggle").textContent = carCalAberto ? "Ocultar calendário" : "Mostrar calendário"

    const grade = $("carteira-cal-grade")
    grade.innerHTML = ""
    const hoje = hojeISO()
    const [a, m] = mesAtual.split("-").map(Number)
    const vazios = new Date(a, m - 1, 1).getDay() // 0 = domingo
    const total = new Date(a, m, 0).getDate()

    for (let i = 0; i < vazios; i++) grade.appendChild(document.createElement("span"))

    for (let d = 1; d <= total; d++) {
        const iso = mesAtual.slice(0, 8) + String(d).padStart(2, "0")
        const mk = carMarcas[iso]
        const b = document.createElement("button")
        b.type = "button"
        b.textContent = String(d)
        b.className = (iso === carDiaSel ? "sel " : "") + (iso === hoje ? "hoje " : "")
            + (mk && mk.ent ? "c-ent " : "") + (mk && mk.sai ? "c-sai" : "")
        b.setAttribute("aria-label", rotuloDia(iso))
        b.addEventListener("click", () => selecionarDiaCarteira(iso === carDiaSel ? "" : iso))
        grade.appendChild(b)
    }
}

function atualizarFiltroCarteira() {
    $("carteira-filtro").style.display = carDiaSel ? "" : "none"
    if (carDiaSel) $("carteira-filtro-rotulo").textContent = "Dia " + formatarData(carDiaSel).slice(0, 5)
}

function selecionarDiaCarteira(iso) {
    carDiaSel = iso
    atualizarFiltroCarteira()
    renderCarteiraCalendario()
    carregarLancamentos(true)
}

$("carteira-cal-toggle").addEventListener("click", () => {
    carCalAberto = !carCalAberto
    renderCarteiraCalendario()
})
$("carteira-ver-mes").addEventListener("click", () => selecionarDiaCarteira(""))

=======
// ---------- Calendário da Carteira ----------
let carDiaSel = "" // dia escolhido no calendário ("" = mês todo)
let carMarcas = {} // dia -> { ent, sai }, só para os pontinhos
let carMarcasMes = ""
let carCalAberto = true
let carCalToken = 0

// Busca só o dia e o tipo de cada lançamento do mês (nenhum valor é somado aqui)
async function carregarMarcasCarteira() {
    const mes = mesAtual
    const token = ++carCalToken
    const { data, error } = await sb.from("lancamentos").select("dia, tipo")
        .gte("dia", mes).lt("dia", somarMeses(mes, 1))
    if (token !== carCalToken || mes !== mesAtual || error) return

    const marcas = {}
    ;(data || []).forEach(r => {
        const m = marcas[r.dia] || (marcas[r.dia] = { ent: false, sai: false })
        if (r.tipo === "entrada") m.ent = true
        else m.sai = true
    })
    carMarcas = marcas
    carMarcasMes = mes
    renderCarteiraCalendario()
}

function renderCarteiraCalendario() {
    $("carteira-cal").style.display = carCalAberto ? "" : "none"
    $("carteira-cal-toggle").textContent = carCalAberto ? "Ocultar calendário" : "Mostrar calendário"

    const grade = $("carteira-cal-grade")
    grade.innerHTML = ""
    const hoje = hojeISO()
    const [a, m] = mesAtual.split("-").map(Number)
    const vazios = new Date(a, m - 1, 1).getDay() // 0 = domingo
    const total = new Date(a, m, 0).getDate()

    for (let i = 0; i < vazios; i++) grade.appendChild(document.createElement("span"))

    for (let d = 1; d <= total; d++) {
        const iso = mesAtual.slice(0, 8) + String(d).padStart(2, "0")
        const mk = carMarcas[iso]
        const b = document.createElement("button")
        b.type = "button"
        b.textContent = String(d)
        b.className = (iso === carDiaSel ? "sel " : "") + (iso === hoje ? "hoje " : "")
            + (mk && mk.ent ? "c-ent " : "") + (mk && mk.sai ? "c-sai" : "")
        b.setAttribute("aria-label", rotuloDia(iso))
        b.addEventListener("click", () => selecionarDiaCarteira(iso === carDiaSel ? "" : iso))
        grade.appendChild(b)
    }
}

function atualizarFiltroCarteira() {
    $("carteira-filtro").style.display = carDiaSel ? "" : "none"
    if (carDiaSel) $("carteira-filtro-rotulo").textContent = "Dia " + formatarData(carDiaSel).slice(0, 5)
}

function selecionarDiaCarteira(iso) {
    carDiaSel = iso
    atualizarFiltroCarteira()
    renderCarteiraCalendario()
    carregarLancamentos(true)
}

$("carteira-cal-toggle").addEventListener("click", () => {
    carCalAberto = !carCalAberto
    renderCarteiraCalendario()
})
$("carteira-ver-mes").addEventListener("click", () => selecionarDiaCarteira(""))

>>>>>>> 2e6e241c9db37b766d93fbf941b6d17a22af61cc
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
        p.textContent = carDiaSel
            ? "Nenhum lançamento neste dia."
            : "Nenhum lançamento ainda. Toque em “+ Entrada” ou “− Saída”."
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
    $("lanc-dia").value = l ? l.dia : (carDiaSel || hojeISO())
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
    if (carDiaSel) carDiaSel = dia
    await carregarCarteira(true)
})


// ============================================================
// NOTAS (bloco de notas)
// ============================================================
const ANOT_POR_PAGINA = 40
const CORES_NOTA = ["padrao", "amarelo", "verde", "azul", "rosa"]
let anotacoes = []
var anotacao = null // nota aberta no editor: { id, cor, fixada }
let salvarTimer = null
let buscaTimer = null
let salvando = false
let precisaSalvar = false
let saindoDoEditor = false
let cargaAnot = 0

function esperar(ms) { return new Promise(r => setTimeout(r, ms)) }

function limparBloco() {
    clearTimeout(salvarTimer)
    anotacoes = []
    anotacao = null
    $("bloco-lista").innerHTML = ""
    $("bloco-busca").value = ""
    $("btn-mais-bloco").style.display = "none"
    $("bloco-visao-editor").style.display = "none"
    $("bloco-visao-lista").style.display = ""
    mostrarMsg($("bloco-msg"), "")
}

// ---------- Lista ----------
function limparTermo(t) {
    return t.replace(/[%_,()\\*]/g, " ").replace(/\s+/g, " ").trim()
}

async function carregarAnotacoes(reiniciar) {
    if (reiniciar) anotacoes = []
    const token = ++cargaAnot
    mostrarMsg($("bloco-msg"), "")
    $("btn-mais-bloco").disabled = true

    const termo = limparTermo($("bloco-busca").value)
    let q = sb.from("notas").select("id, titulo, texto, fixada, cor, dia, hora, atualizada_em")
    if (termo) q = q.or("titulo.ilike.%" + termo + "%,texto.ilike.%" + termo + "%")

    const ini = anotacoes.length
    const { data, error } = await q
        .order("fixada", { ascending: false })
        .order("atualizada_em", { ascending: false })
        .range(ini, ini + ANOT_POR_PAGINA - 1)

    $("btn-mais-bloco").disabled = false
    if (token !== cargaAnot) return
    if (error) { mostrarMsg($("bloco-msg"), "Não foi possível carregar as notas.", "erro"); return }

    const novos = data || []
    anotacoes = anotacoes.concat(novos)
    $("btn-mais-bloco").style.display = novos.length === ANOT_POR_PAGINA ? "" : "none"
    renderAnotacoes(termo)
}

function criarCardAnotacao(n) {
    const card = document.createElement("div")
    card.className = "anot-card cor-" + n.cor
    card.tabIndex = 0
    card.setAttribute("role", "button")

    const resumo = (n.texto || "").replace(/\s+/g, " ").trim()

    if (n.titulo) {
        const t = document.createElement("h3")
        t.textContent = n.titulo
        card.appendChild(t)
    }
    const p = document.createElement("p")
    p.textContent = resumo ? (resumo.length > 160 ? resumo.slice(0, 160) + "…" : resumo) : (n.titulo ? "" : "Sem conteúdo")
    if (p.textContent) card.appendChild(p)

    const quando = new Date(n.atualizada_em).toLocaleString("pt-BR",
        { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    const s = document.createElement("small")
    if (n.fixada) s.appendChild(elIcone("pin"))
    s.appendChild(document.createTextNode((n.fixada ? " " : "") + "Editada em " + quando))
    card.appendChild(s)

    card.addEventListener("click", () => abrirEditor(n))
    card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirEditor(n) }
    })
    return card
}

function renderAnotacoes(termo) {
    const lista = $("bloco-lista")
    lista.innerHTML = ""

    if (!anotacoes.length) {
        const p = document.createElement("p")
        p.className = "sub"
        p.textContent = termo ? "Nenhuma nota encontrada." : "Nenhuma nota ainda. Toque no botão + para escrever a primeira."
        lista.appendChild(p)
        return
    }

    const temFixadas = anotacoes.some(n => n.fixada)
    let ultimo = null
    let colunas = null
    anotacoes.forEach(n => {
        if (!colunas || n.fixada !== ultimo) {
            if (temFixadas) {
                const h = document.createElement("h3")
                h.className = "anot-grupo"
                h.textContent = n.fixada ? "Fixadas" : "Outras"
                lista.appendChild(h)
            }
            colunas = document.createElement("div")
            colunas.className = "anot-colunas"
            lista.appendChild(colunas)
        }
        ultimo = n.fixada
        colunas.appendChild(criarCardAnotacao(n))
    })
}

$("bloco-busca").addEventListener("input", () => {
    clearTimeout(buscaTimer)
    buscaTimer = setTimeout(() => carregarAnotacoes(true), 300)
})
$("btn-mais-bloco").addEventListener("click", () => carregarAnotacoes(false))
$("btn-nova-anotacao").addEventListener("click", () => abrirEditor(null))

// ---------- Editor ----------
let statusTimer = null

function statusEditor(txt, erro) {
    const el = $("editor-status")
    clearTimeout(statusTimer)
    el.textContent = txt
    el.style.color = erro ? "var(--erro)" : ""
    // avisos de sucesso ("Salvo ✓", "Copiado ✓") somem sozinhos
    if (txt.endsWith("✓")) statusTimer = setTimeout(() => { el.textContent = "" }, 2200)
}

function editorVazio() {
    return !$("editor-titulo").value.trim() && !$("editor-texto").value.trim()
}

function atualizarContador() {
    const t = $("editor-texto").value
    const palavras = t.trim() ? t.trim().split(/\s+/).length : 0
    $("editor-contador").textContent = t.length + " caracteres · " + palavras + (palavras === 1 ? " palavra" : " palavras")
}

function aplicarCorEditor(cor) {
    anotacao.cor = cor
    CORES_NOTA.forEach(c => $("editor-caixa").classList.toggle("cor-" + c, c === cor))
    document.querySelectorAll("#editor-cores button").forEach(b => b.classList.toggle("sel", b.dataset.cor === cor))
}

function aplicarFixadaEditor(v) {
    anotacao.fixada = v
    $("editor-fixar").innerHTML = ICONES.pin + "<span>" + (v ? "Fixada" : "Fixar") + "</span>"
    $("editor-fixar").classList.toggle("fixada", v)
}

function abrirEditor(n) {
    anotacao = { id: n ? n.id : null, cor: "padrao", fixada: false }
    $("editor-titulo").value = n && n.titulo ? n.titulo : ""
    $("editor-texto").value = n ? n.texto : ""
    $("editor-dia").value = n ? n.dia : hojeISO()
    $("editor-hora").value = n ? (n.hora ? n.hora.slice(0, 5) : "") : horaAgora()
    aplicarCorEditor(n ? n.cor : "padrao")
    aplicarFixadaEditor(n ? !!n.fixada : false)
    atualizarContador()
    statusEditor("")
    $("bloco-visao-lista").style.display = "none"
    $("bloco-visao-editor").style.display = ""
    if (n) $("editor-texto").focus()
    else $("editor-titulo").focus()
}

// Salvamento automático: cria a nota na primeira vez que há conteúdo e depois só atualiza.
async function salvarAnotacao() {
    clearTimeout(salvarTimer)
    if (!anotacao) return
    if (salvando) { precisaSalvar = true; return }

    if (editorVazio()) {
        statusEditor(anotacao.id ? "Nota vazia: escreva algo ou apague" : "")
        return
    }

    salvando = true
    statusEditor("Salvando…")
    const campos = {
        titulo: $("editor-titulo").value.trim() || null,
        texto: $("editor-texto").value,
        fixada: anotacao.fixada,
        cor: anotacao.cor,
        dia: $("editor-dia").value || hojeISO(),
        hora: $("editor-hora").value || null
    }

    let error = null
    if (anotacao.id) {
        const r = await sb.from("notas").update(campos).eq("id", anotacao.id)
        error = r.error
    } else {
        const r = await sb.from("notas").insert(campos).select("id").single()
        error = r.error
        if (!error && anotacao) anotacao.id = r.data.id
    }

    salvando = false
    statusEditor(error ? "Não foi possível salvar" : "Salvo ✓", !!error)
    if (precisaSalvar) { precisaSalvar = false; await salvarAnotacao() }
}

function agendarSalvar() {
    if (!anotacao) return
    statusEditor("Editando…")
    atualizarContador()
    clearTimeout(salvarTimer)
    salvarTimer = setTimeout(salvarAnotacao, 800)
}

async function voltarParaLista() {
    anotacao = null
    $("bloco-visao-editor").style.display = "none"
    $("bloco-visao-lista").style.display = ""
    await carregarAnotacoes(true)
}

async function sairDoEditor() {
    if (!anotacao || saindoDoEditor) return
    saindoDoEditor = true
    clearTimeout(salvarTimer)
    await salvarAnotacao()
    while (salvando) await esperar(50)
    // nota que ficou totalmente vazia não vale guardar
    if (anotacao && anotacao.id && editorVazio()) {
        await sb.from("notas").delete().eq("id", anotacao.id)
    }
    saindoDoEditor = false
    await voltarParaLista()
}

;["editor-titulo", "editor-texto", "editor-dia", "editor-hora"].forEach(id => {
    $(id).addEventListener("input", agendarSalvar)
})

document.querySelectorAll("#editor-cores button").forEach(b => {
    b.addEventListener("click", () => {
        if (!anotacao) return
        aplicarCorEditor(b.dataset.cor)
        agendarSalvar()
    })
})

$("editor-fixar").addEventListener("click", () => {
    if (!anotacao) return
    aplicarFixadaEditor(!anotacao.fixada)
    agendarSalvar()
})

$("editor-copiar").addEventListener("click", async () => {
    const t = $("editor-titulo").value.trim()
    const x = $("editor-texto").value
    const txt = t && x ? t + "\n\n" + x : (t || x)
    try {
        await navigator.clipboard.writeText(txt)
        statusEditor("Copiado ✓")
    } catch (_) {
        statusEditor("Não foi possível copiar", true)
    }
})

$("editor-apagar").addEventListener("click", async () => {
    if (!anotacao) return
    if (!confirm("Apagar esta nota? Essa ação não pode ser desfeita.")) return
    clearTimeout(salvarTimer)
    precisaSalvar = false
    while (salvando) await esperar(50)
    if (anotacao.id) {
        const { error } = await sb.from("notas").delete().eq("id", anotacao.id)
        if (error) { statusEditor("Não foi possível apagar", true); return }
    }
    await voltarParaLista()
})

$("btn-voltar-bloco").addEventListener("click", sairDoEditor)

// no celular, ao trocar de app ou bloquear a tela, salva na hora
document.addEventListener("visibilitychange", () => {
    if (document.hidden && anotacao) salvarAnotacao()
})

// Usada pelo Dia a dia: abre uma nota direto no editor
async function abrirNotaNoBloco(id) {
    const { data, error } = await sb.from("notas")
        .select("id, titulo, texto, fixada, cor, dia, hora").eq("id", id).single()
    if (error || !data) { mostrarMsg($("dias-msg"), "Não foi possível abrir a nota.", "erro"); return }
    mostrarAbaApp("bloco")
    abrirEditor(data)
}


// ============================================================
// DIA A DIA: um dia por vez
// ============================================================
function lerRecolhidoHoje() {
    try { return localStorage.getItem("notas_hoje_recolhido") === "1" } catch (_) { return false }
}

function salvarRecolhidoHoje(v) {
    try { localStorage.setItem("notas_hoje_recolhido", v ? "1" : "0") } catch (_) {}
}

let diaAtual = hojeISO()
let diaRecolhido = lerRecolhidoHoje()

let calMes = mesIni(hojeISO()) // mês mostrado no calendário ("AAAA-MM-01")
let calAberto = false
let calMarcas = new Set() // dias do mês com algum registro
let calToken = 0

function somarDias(iso, n) {
    const [a, m, d] = iso.split("-").map(Number)
    const x = new Date(a, m - 1, d + n)
    return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0")
}

function rotuloDia(iso) {
    const [a, m, d] = iso.split("-").map(Number)
    const semana = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long" })
    const txt = semana + ", " + String(d).padStart(2, "0") + "/" + String(m).padStart(2, "0") + "/" + a
    return iso === hojeISO() ? "Hoje · " + txt : txt
}

function atualizarNavDia() {
    $("dia-rotulo").textContent = rotuloDia(diaAtual)
    $("dia-proximo").disabled = diaAtual >= hojeISO()
    $("dia-hoje").style.display = diaAtual === hojeISO() ? "none" : ""
    renderCalendario()
}

// Calendário do mês. O dia escolhido fica destacado; hoje tem borda; dias com registro têm um ponto.
function renderCalendario() {
    $("dia-calendario").style.display = calAberto ? "" : "none"
    $("cal-toggle").textContent = calAberto ? "Ocultar calendário" : "Mostrar calendário"
    $("cal-titulo").textContent = rotuloMes(calMes)
    $("cal-mes-prox").disabled = calMes >= mesIni(hojeISO())

    const grade = $("cal-grade")
    grade.innerHTML = ""
    const hoje = hojeISO()
    const [a, m] = calMes.split("-").map(Number)
    const vazios = new Date(a, m - 1, 1).getDay() // 0 = domingo
    const total = new Date(a, m, 0).getDate()

    for (let i = 0; i < vazios; i++) grade.appendChild(document.createElement("span"))

    for (let d = 1; d <= total; d++) {
        const iso = calMes.slice(0, 8) + String(d).padStart(2, "0")
        const b = document.createElement("button")
        b.type = "button"
        b.textContent = String(d)
        b.className = (iso === diaAtual ? "sel " : "") + (iso === hoje ? "hoje " : "") + (calMarcas.has(iso) ? "marca" : "")
        b.disabled = iso > hoje
        b.setAttribute("aria-label", rotuloDia(iso))
        b.addEventListener("click", () => { if (iso !== diaAtual) definirDia(iso) })
        grade.appendChild(b)
    }
}

// Busca quais dias do mês têm registro (só para os pontinhos)
async function carregarMarcasCal() {
    const mes = calMes
    const token = ++calToken
    const { data, error } = await sb.from("linha_do_tempo").select("dia")
        .gte("dia", mes).lt("dia", somarMeses(mes, 1))
    if (token !== calToken || mes !== calMes || error) return
    calMarcas = new Set((data || []).map(r => r.dia))
    renderCalendario()
}

$("cal-mes-ant").addEventListener("click", () => {
    calMes = somarMeses(calMes, -1)
    calMarcas = new Set()
    renderCalendario()
    carregarMarcasCal()
})
$("cal-mes-prox").addEventListener("click", () => {
    if (calMes >= mesIni(hojeISO())) return
    calMes = somarMeses(calMes, 1)
    calMarcas = new Set()
    renderCalendario()
    carregarMarcasCal()
})
$("cal-toggle").addEventListener("click", () => {
    calAberto = !calAberto
    renderCalendario()
})

function definirDia(iso) {
    dirDia = iso > diaAtual ? "dir" : "esq"
    diaAtual = iso
    if (calMes !== mesIni(iso)) { calMes = mesIni(iso); calMarcas = new Set() }
    diaRecolhido = iso === hojeISO() ? lerRecolhidoHoje() : false
    return carregarDias()
}

function limparDias() {
    itensDias = []
    diaAtual = hojeISO()
    calMes = mesIni(hojeISO())
    calMarcas = new Set()
    diaRecolhido = lerRecolhidoHoje()
    $("dias-lista").innerHTML = ""
    mostrarMsg($("dias-msg"), "")
}

async function carregarDias() {
    const dia = diaAtual
    mostrarMsg($("dias-msg"), "")
    atualizarNavDia()

    const { data, error } = await sb.from("linha_do_tempo").select("*")
        .eq("dia", dia)
        .order("tipo")
        .order("hora")
        .order("criado_em")
        .order("item_id")

    if (dia !== diaAtual) return
    if (error) { mostrarMsg($("dias-msg"), "Não foi possível carregar o dia a dia.", "erro"); return }

    itensDias = data || []
    renderDias()
    carregarMarcasCal()
}

function resumoDia() {
    const c = { nota: 0, lugar: 0, caixinhas: 0, lancamento: 0 }
    itensDias.forEach(i => { c[i.tipo] = (c[i.tipo] || 0) + (i.tipo === "caixinhas" ? Number(i.qtd) : 1) })
    const partes = []
    if (c.nota) partes.push(c.nota + (c.nota === 1 ? " nota" : " notas"))
    if (c.lugar) partes.push(c.lugar + (c.lugar === 1 ? " lugar" : " lugares"))
    if (c.caixinhas) partes.push(c.caixinhas + (c.caixinhas === 1 ? " caixinha" : " caixinhas"))
    if (c.lancamento) partes.push(c.lancamento + (c.lancamento === 1 ? " lançamento" : " lançamentos"))
    return partes.length ? partes.join(" · ") : "Nada registrado"
}

function renderDias() {
    const lista = $("dias-lista")
    lista.innerHTML = ""

    // desliza na direção em que o dia mudou
    lista.classList.remove("desliza-dir", "desliza-esq")
    if (dirDia) {
        void lista.offsetWidth
        lista.classList.add("desliza-" + dirDia)
        dirDia = ""
    }

    // totais de dinheiro do dia
    let entradas = 0, saidas = 0
    itensDias.forEach(i => {
        if (i.tipo !== "lancamento") return
        if (i.detalhe === "entrada") entradas += Number(i.valor_centavos)
        else saidas += Number(i.valor_centavos)
    })

    const cab = document.createElement("button")
    cab.type = "button"
    cab.className = "dia-resumo"
    cab.setAttribute("aria-expanded", String(!diaRecolhido))

    const topo = document.createElement("span")
    topo.className = "topo"
    const txt = document.createElement("span")
    txt.textContent = resumoDia()
    topo.appendChild(txt)
    const caixa = document.createElement("span")
    caixa.innerHTML = '<svg class="seta" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'
    topo.appendChild(caixa.firstChild)
    cab.appendChild(topo)

    if (entradas || saidas) {
        const din = document.createElement("span")
        din.className = "dinheiro"
        ;[["Entradas", entradas], ["Saídas", saidas]].forEach(([rotulo, valor]) => {
            if (!valor) return
            const s = document.createElement("span")
            s.appendChild(document.createTextNode(rotulo + " "))
            const b = document.createElement("b")
            b.textContent = formatarReais(valor)
            s.appendChild(b)
            din.appendChild(s)
        })
        cab.appendChild(din)
    }

    cab.addEventListener("click", () => {
        diaRecolhido = !diaRecolhido
        if (diaAtual === hojeISO()) salvarRecolhidoHoje(diaRecolhido)
        renderDias()
    })
    lista.appendChild(cab)

    if (diaRecolhido) return

    if (!itensDias.length) {
        const p = document.createElement("p")
        p.className = "sub"
        p.textContent = "Nada registrado neste dia."
        lista.appendChild(p)
        return
    }

    const linha = document.createElement("div")
    linha.className = "linha-tempo"
    itensDias.forEach(it => linha.appendChild(criarItemDia(it)))
    lista.appendChild(linha)
}

$("dia-anterior").addEventListener("click", () => definirDia(somarDias(diaAtual, -1)))
$("dia-proximo").addEventListener("click", () => {
    if (diaAtual < hojeISO()) definirDia(somarDias(diaAtual, 1))
})
$("dia-hoje").addEventListener("click", () => definirDia(hojeISO()))


// ---------- Desmarcar todas as caixinhas ----------
$("btn-desmarcar-todas").addEventListener("click", async () => {
    if (!metaAberta) return
    const marcadas = metaAberta.caixinhas.filter(c => c.marcada_em).length
    if (!marcadas) { mostrarMsg($("meta-msg"), "Não há caixinhas marcadas."); return }
    if (!confirm("Desmarcar as " + marcadas + " caixinhas marcadas? O progresso volta a zero.")) return

    const { error } = await sb.from("caixinhas")
        .update({ marcada_em: null })
        .eq("meta_id", metaAberta.resumo.id)
        .not("marcada_em", "is", null)
    if (error) { mostrarMsg($("meta-msg"), "Não foi possível desmarcar as caixinhas.", "erro"); return }

    metaAberta.caixinhas.forEach(c => { c.marcada_em = null })
    mostrarMsg($("meta-msg"), "")
    renderDetalheMeta()
})


// ============================================================
// BOTÃO FLUTUANTE (+) E TECLADO
// ============================================================
const ROTULO_FAB = {
    dias: "Nova nota",
    carteira: "Novo lançamento",
    metas: "Nova meta",
    bloco: "Nova nota",
    lugares: "Novo lugar",
    ponto: "Nova batida"
}

function abaAtual() {
    return ABAS_APP.find(a => $("painel-" + a).style.display !== "none")
}

// Mostra o (+) em todas as telas, menos dentro do editor de nota e do detalhe de uma meta.
function atualizarFab() {
    const aba = abaAtual()
    const ocultar = (aba === "bloco" && $("bloco-visao-editor").style.display !== "none")
        || (aba === "metas" && $("metas-visao-detalhe").style.display !== "none")
    $("fab").style.display = ocultar ? "none" : ""
    $("fab").setAttribute("aria-label", ROTULO_FAB[aba] || "Adicionar")
}

// Observa as trocas de tela (que o app faz mudando o display) e reavalia o (+).
const observadorFab = new MutationObserver(atualizarFab)
ABAS_APP.map(a => "painel-" + a).concat(["bloco-visao-editor", "metas-visao-detalhe"]).forEach(id => {
    observadorFab.observe($(id), { attributes: true, attributeFilter: ["style"] })
})
atualizarFab()

$("fab").addEventListener("click", () => {
    const aba = abaAtual()
    if (aba === "dias") abrirModalNota(null)
    else if (aba === "carteira") abrirModalLanc("saida", null)
    else if (aba === "metas") abrirModalMeta()
    else if (aba === "bloco") abrirEditor(null)
    else if (aba === "lugares") abrirModalLugar()
    else if (aba === "ponto") pontoFab()
})

// No celular, esconde a barra inferior e o (+) enquanto o teclado está aberto.
function campoDeTexto(el) {
    return !!(el && el.matches && el.matches("input, textarea, select"))
}

document.addEventListener("focusin", (e) => {
    if (window.matchMedia("(pointer: coarse)").matches && campoDeTexto(e.target)) {
        document.body.classList.add("teclado")
    }
})

document.addEventListener("focusout", () => {
    setTimeout(() => {
        if (!campoDeTexto(document.activeElement)) document.body.classList.remove("teclado")
    }, 80)
})


// ============================================================
// FASE 2: ícones, anel de progresso, comemoração e gestos
// ============================================================
const ICONES = {
    nota: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
    lugar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    caixinhas: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M3 8l3-4h12l3 4"/><path d="M10 12h4"/></svg>',
    entrada: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M8 13l4 4 4-4"/></svg>',
    saida: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 17V7M8 11l4-4 4 4"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5"/><path d="M9 3h6l-1 6 3 3H7l3-3z"/></svg>'
}

function elIcone(nome) {
    const s = document.createElement("span")
    s.className = "ic-inline"
    s.innerHTML = ICONES[nome]
    return s
}

// ---------- Anel de progresso ----------
function criarAnel(pct, tam) {
    const raio = (tam - 10) / 2
    const circ = 2 * Math.PI * raio
    const c = tam / 2

    const el = document.createElement("div")
    el.className = "anel"
    el.style.width = tam + "px"
    el.style.height = tam + "px"
    el.dataset.circ = String(circ)
    el.innerHTML = '<svg width="' + tam + '" height="' + tam + '" viewBox="0 0 ' + tam + " " + tam + '" aria-hidden="true">'
        + '<circle class="trilho" cx="' + c + '" cy="' + c + '" r="' + raio + '" fill="none" stroke-width="8"/>'
        + '<circle class="valor" cx="' + c + '" cy="' + c + '" r="' + raio + '" fill="none" stroke-width="8"'
        + ' stroke-dasharray="' + circ + '" stroke-dashoffset="' + circ + '"/></svg><b></b>'

    const num = el.querySelector("b")
    num.style.fontSize = tam >= 100 ? "26px" : "14px"
    num.textContent = pct + "%"

    // dois quadros de espera: assim o anel parte do zero e anima até o valor
    requestAnimationFrame(() => requestAnimationFrame(() => atualizarAnel(el, pct)))
    return el
}

function atualizarAnel(el, pct) {
    const circ = Number(el.dataset.circ)
    el.querySelector(".valor").style.strokeDashoffset = String(circ * (1 - pct / 100))
    el.querySelector("b").textContent = pct + "%"
}

// ---------- Comemoração ao completar uma meta ----------
function celebrar() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const cores = ["#2f6f5e", "#5fb59d", "#f2c94c", "#eb8fb0", "#6ea8e8"]
    for (let i = 0; i < 36; i++) {
        const p = document.createElement("span")
        p.className = "confete"
        p.style.left = Math.random() * 100 + "vw"
        p.style.background = cores[i % cores.length]
        p.style.setProperty("--dx", (Math.random() * 120 - 60) + "px")
        p.style.setProperty("--rot", (Math.random() * 720 - 360) + "deg")
        p.style.animationDelay = (Math.random() * 0.25) + "s"
        p.style.animationDuration = (1.3 + Math.random() * 0.9) + "s"
        document.body.appendChild(p)
        setTimeout(() => p.remove(), 2800)
    }
    if (navigator.vibrate) navigator.vibrate([30, 40, 30])
}

// ---------- Dia a dia: deslizar para trocar de dia ----------
let dirDia = "" // direção da última troca de dia ("dir" ou "esq"), usada na animação
let toqueX = null
let toqueY = null

$("painel-dias").addEventListener("touchstart", (e) => {
    toqueX = null
    if (e.touches.length !== 1) return
    if (e.target.closest && e.target.closest(".calendario")) return // não troca de dia ao tocar no calendário
    toqueX = e.touches[0].clientX
    toqueY = e.touches[0].clientY
}, { passive: true })

$("painel-dias").addEventListener("touchend", (e) => {
    if (toqueX === null) return
    const t = e.changedTouches[0]
    const dx = t.clientX - toqueX
    const dy = t.clientY - toqueY
    toqueX = null
    if (Math.abs(dx) < 70 || Math.abs(dy) > 45) return
    if (dx > 0) definirDia(somarDias(diaAtual, -1))
    else if (diaAtual < hojeISO()) definirDia(somarDias(diaAtual, 1))
}, { passive: true })

// ---------- Tema (Automático / Claro / Escuro) ----------
const TEMA_COR = { claro: "#f6f5f2", escuro: "#141311" }

function lerTema() {
    try {
        const t = localStorage.getItem("notas_tema")
        return t === "claro" || t === "escuro" ? t : "auto"
    } catch (_) { return "auto" }
}

function salvarTema(t) {
    try {
        if (t === "auto") localStorage.removeItem("notas_tema")
        else localStorage.setItem("notas_tema", t)
    } catch (_) {}
}

function aplicarTema(t) {
    const raiz = document.documentElement
    const forcado = t === "claro" || t === "escuro"
    if (forcado) {
        raiz.dataset.tema = t
        raiz.style.colorScheme = t === "escuro" ? "dark" : "light"
    } else {
        delete raiz.dataset.tema
        raiz.style.colorScheme = ""
    }
    // cor da barra do navegador/celular
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
        const meta = (m.media || "").includes("dark") ? "escuro" : "claro"
        m.content = TEMA_COR[forcado ? t : meta]
    })
    document.querySelectorAll("#tema-opcoes button").forEach(b => {
        b.classList.toggle("sel", b.dataset.tema === t)
    })
}

document.querySelectorAll("#tema-opcoes button").forEach(b => {
    b.addEventListener("click", () => {
        salvarTema(b.dataset.tema)
        aplicarTema(b.dataset.tema)
    })
})
aplicarTema(lerTema())

// ---------- App instalável ----------
if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {})
    })
}
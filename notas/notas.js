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
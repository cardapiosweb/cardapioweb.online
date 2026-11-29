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
})

// ---------- App ----------
function abrirApp(sessao) {
    $("app-email").textContent = sessao.user.email
    mostrarTela("tela-app")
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
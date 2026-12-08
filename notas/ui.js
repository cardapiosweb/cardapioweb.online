// ============================================================
// UI: toasts, esqueletos, indicadores, transições e refinos.
// Carregado por último (depois do notas.js e do ponto.js).
// Nada aqui é obrigatório: se este arquivo falhar, o app segue normal.
// ============================================================
const UI_REDUZIDO = window.matchMedia("(prefers-reduced-motion: reduce)").matches

function uiSeguro(nome, fn) {
    try { fn() } catch (erro) { console.warn("ui: " + nome, erro) }
}

// ---------- Toast ----------
const UI_SVG_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
const UI_SVG_ERRO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>'

function uiToast(texto, tipo, opcoes) {
    opcoes = opcoes || {}
    let caixa = document.getElementById("toasts")
    if (!caixa) {
        caixa = document.createElement("div")
        caixa.id = "toasts"
        caixa.setAttribute("role", "status")
        caixa.setAttribute("aria-live", "polite")
        document.body.appendChild(caixa)
    }
    // não repete o mesmo aviso (avisos com botão nunca são trocados)
    if (!opcoes.acao) {
        ;[...caixa.children].forEach(t => { if (t.dataset.txt === texto && !t.dataset.acao) t.remove() })
    }

    const t = document.createElement("div")
    t.className = "toast" + (tipo === "erro" ? " erro" : "") + (opcoes.acao ? " com-acao" : "")
    t.dataset.txt = texto
    if (opcoes.acao) t.dataset.acao = "1"
    t.innerHTML = tipo === "erro" ? UI_SVG_ERRO : UI_SVG_OK

    const s = document.createElement("span")
    s.textContent = texto
    t.appendChild(s)

    const fechar = () => {
        t.classList.add("sai-t")
        setTimeout(() => t.remove(), 260)
    }

    if (opcoes.acao) {
        const b = document.createElement("button")
        b.type = "button"
        b.textContent = opcoes.acao
        b.addEventListener("click", () => {
            fechar()
            if (opcoes.aoClicar) opcoes.aoClicar()
        })
        t.appendChild(b)
    }

    caixa.appendChild(t)
    while (caixa.children.length > 3) caixa.firstChild.remove()

    const duracao = opcoes.duracao !== undefined ? opcoes.duracao : (tipo === "erro" ? 4500 : 2600)
    if (duracao > 0) setTimeout(fechar, duracao)
}

// Aviso "Apagado · Desfazer": refaz o registro apagado (ele volta com um id novo).
function uiDesfazer(rotulo, tabela, linha, recarregar) {
    uiToast(rotulo, "ok", {
        acao: "Desfazer",
        duracao: 7000,
        aoClicar: async () => {
            const { error } = await sb.from(tabela).insert(linha)
            if (error) { uiToast("Não foi possível desfazer.", "erro"); return }
            uiToast("Restaurado.", "ok")
            if (recarregar) await recarregar()
        }
    })
}

// Avisos de sucesso e de erro viram toast. Os de dentro de janelas e da tela de
// login continuam no lugar, porque ali a pessoa está olhando para o formulário.
uiSeguro("mensagens", () => {
    const original = window.mostrarMsg
    window.mostrarMsg = function (el, texto, tipo) {
        const dentro = el && el.closest && el.closest(".modal, #tela-auth, #tela-nova-senha")
        if (texto && (tipo === "ok" || tipo === "erro") && !dentro) {
            original(el, "", "")
            uiToast(texto, tipo)
            return
        }
        original(el, texto, tipo)
    }
})

// ---------- Esqueleto de carregamento ----------
function uiEsqueleto(alvo, qtd) {
    for (let i = 0; i < qtd; i++) {
        const e = document.createElement("div")
        e.className = "esq"
        e.style.height = (i === 0 ? 56 : 72) + "px"
        alvo.appendChild(e)
    }
}

// Mostra o esqueleto só quando a lista ainda está vazia e tira quando a carga
// termina, com sucesso ou com erro.
uiSeguro("esqueletos", () => {
    ;[
        ["carregarDias", "dias-lista", 3],
        ["carregarCarteira", "carteira-lista", 3],
        ["carregarAnotacoes", "bloco-lista", 3],
        ["carregarMetas", "metas-lista", 2],
        ["carregarLugares", "lugares-lista", 3],
        ["carregarPonto", "ponto-batidas", 2]
    ].forEach(([nome, lista, qtd]) => {
        const original = window[nome]
        if (typeof original !== "function") return
        window[nome] = async function (...args) {
            const alvo = document.getElementById(lista)
            if (alvo && !alvo.children.length) uiEsqueleto(alvo, qtd)
            try { return await original.apply(this, args) }
            finally { if (alvo) alvo.querySelectorAll(".esq").forEach(e => e.remove()) }
        }
    })
})

// ---------- Indicador deslizante (barra inferior e abas do Ponto) ----------
function uiIndicador(cont, ativoSel, alvoDe, classe) {
    if (!cont) return
    const ind = document.createElement("span")
    ind.className = classe
    ind.setAttribute("aria-hidden", "true")
    cont.insertBefore(ind, cont.firstChild)

    let primeira = true
    const posicionar = () => {
        const ativo = cont.querySelector(ativoSel)
        if (!ativo) { ind.style.opacity = "0"; return }
        const r = alvoDe(ativo).getBoundingClientRect()
        if (!r.width) return
        const c = cont.getBoundingClientRect()
        if (primeira) ind.style.transition = "none"
        ind.style.width = r.width + "px"
        ind.style.height = r.height + "px"
        ind.style.opacity = "1"
        ind.style.transform = "translate(" + (r.left - c.left - cont.clientLeft) + "px,"
            + (r.top - c.top - cont.clientTop) + "px)"
        if (primeira) { void ind.offsetWidth; ind.style.transition = ""; primeira = false }
    }
    new MutationObserver(posicionar).observe(cont, { attributes: true, attributeFilter: ["class"], subtree: true })
    if (window.ResizeObserver) new ResizeObserver(posicionar).observe(cont)
    window.addEventListener("resize", posicionar)
    posicionar()
}

uiSeguro("indicadores", () => {
    uiIndicador(document.querySelector(".nav-app"), "button.ativa", b => b.querySelector(".ic"), "ind-nav")
    uiIndicador(document.querySelector(".ponto-abas"), "button.ativa", b => b, "ind-aba")
})

// ---------- Transição entre abas (entra pelo lado para onde você foi) ----------
function uiEntrar(el, dir) {
    if (!el || UI_REDUZIDO) return
    el.classList.remove("entra-dir", "entra-esq")
    void el.offsetWidth
    el.classList.add("entra-" + dir)
    el.addEventListener("animationend", function fim(e) {
        if (e.target !== el) return
        el.classList.remove("entra-dir", "entra-esq")
        el.removeEventListener("animationend", fim)
    })
}

uiSeguro("transicoes", () => {
    const ORDEM = ["bloco", "metas", "dias", "carteira", "ponto"]
    const abas = window.mostrarAbaApp
    window.mostrarAbaApp = function (aba) {
        const antes = abaAtual()
        const r = abas.apply(this, arguments)
        const de = ORDEM.indexOf(antes)
        const para = ORDEM.indexOf(aba)
        if (de !== -1 && para !== -1 && de !== para) {
            uiEntrar(document.getElementById("painel-" + aba), para > de ? "dir" : "esq")
        }
        return r
    }

    const ORDEM_PONTO = ["dia", "ciclo", "salario", "extrato"]
    const interna = window.pontoMostrarAba
    if (typeof interna === "function") {
        window.pontoMostrarAba = function (nome) {
            const atual = [...document.querySelectorAll("[data-ponto-sec]")].find(s => s.style.display !== "none")
            const antes = atual ? atual.dataset.pontoSec : null
            const r = interna.apply(this, arguments)
            if (antes && antes !== nome) {
                uiEntrar(document.querySelector('[data-ponto-sec="' + nome + '"]'),
                    ORDEM_PONTO.indexOf(nome) > ORDEM_PONTO.indexOf(antes) ? "dir" : "esq")
            }
            return r
        }
    }
})

// ---------- Números que contam até o valor novo ----------
function uiContar(id) {
    const el = document.getElementById(id)
    if (!el || UI_REDUZIDO) return
    const ler = (t) => {
        const n = Number(String(t).replace(/[^\d,-]/g, "").replace(",", "."))
        return isFinite(n) ? n : null
    }

    let atual = ler(el.textContent) || 0
    let escrito = el.textContent
    let raf = 0

    new MutationObserver(() => {
        if (el.textContent === escrito) return // foi a própria animação que escreveu
        const alvo = ler(el.textContent)
        if (alvo === null) { escrito = el.textContent; atual = 0; return }
        if (alvo === atual) { escrito = el.textContent; return }

        const de = atual
        const t0 = performance.now()
        cancelAnimationFrame(raf)
        const passo = (agora) => {
            const k = Math.min(1, (agora - t0) / 450)
            atual = de + (alvo - de) * (1 - Math.pow(1 - k, 3))
            escrito = formatarReais(Math.round(atual * 100))
            el.textContent = escrito
            if (k < 1) raf = requestAnimationFrame(passo)
        }
        passo(t0)
        raf = requestAnimationFrame(passo)
    }).observe(el, { childList: true, characterData: true, subtree: true })
}

uiSeguro("numeros", () => {
    ;["carteira-saldo", "mes-entradas", "mes-saidas", "mes-resultado"].forEach(uiContar)
})

// ---------- Estados vazios com ícone ----------
uiSeguro("vazios", () => {
    const svg = (corpo) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + corpo + "</svg>"
    const ICONE = {
        "dias-lista": svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
        "bloco-lista": svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>'),
        "metas-lista": svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'),
        "carteira-lista": svg('<path d="M4 7a2 2 0 0 1 2-2h12v4"/><path d="M4 7v10a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2z"/><circle cx="16.5" cy="14" r="1"/>'),
        "lugares-lista": svg('<path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
        "ponto-batidas": svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')
    }
    Object.keys(ICONE).forEach(id => {
        const cont = document.getElementById(id)
        if (!cont) return
        new MutationObserver(() => {
            const p = cont.lastElementChild
            if (!p || !p.matches("p.sub") || p.classList.contains("estado-vazio")) return
            p.classList.add("estado-vazio")
            const ic = document.createElement("span")
            ic.className = "ev-ico"
            ic.innerHTML = ICONE[id]
            p.insertBefore(ic, p.firstChild)
        }).observe(cont, { childList: true })
    })
})

// ---------- Ícones das ocorrências do Ponto ----------
const UI_OCORRENCIA = {
    abono: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/></svg>',
    atestado: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>',
    folga: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/></svg>',
    feriado: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4"/><path d="M6 4h11l-2 4 2 4H6"/></svg>',
    hora_extra_paga: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
}

function uiIconeOcorrencia(tipo) {
    const s = document.createElement("span")
    s.className = "oc-ico oc-" + (UI_OCORRENCIA[tipo] ? tipo : "abono")
    s.innerHTML = UI_OCORRENCIA[tipo] || UI_OCORRENCIA.abono
    return s
}

// ---------- Confirmação ao bater o ponto ----------
function uiBateu() {
    const b = document.getElementById("ponto-bater")
    if (!b) return
    b.classList.remove("bateu")
    void b.offsetWidth
    b.classList.add("bateu")
    setTimeout(() => b.classList.remove("bateu"), 900)
}

/// ---------- Itens apagados saem recolhendo ----------
// Recolhe o item assim que "Apagar" (ou ×) é tocado. Se o apagar falhar, o item volta.
uiSeguro("saida", () => {
    document.addEventListener("click", (e) => {
        const botao = e.target.closest && e.target.closest("button")
        if (!botao || !/^(Apagar|×)$/.test(botao.textContent.trim())) return

        const chip = botao.classList.contains("bat-x") ? botao.closest(".bat-chip") : null
        const item = chip || botao.closest(".lanc-item, .lugar, .dia-item")
        if (!item) return

        if (chip) {
            item.classList.add("item-sai-leve")
        } else {
            item.style.height = item.offsetHeight + "px"
            void item.offsetWidth
            item.classList.add("item-sai")
        }
        setTimeout(() => {
            if (!item.isConnected) return // a lista foi recarregada: o item já saiu de vez
            item.classList.remove("item-sai", "item-sai-leve")
            item.style.height = ""
        }, 2500)
    }, true)
})

// ---------- Janelas: arrastar a barrinha para baixo fecha ----------
uiSeguro("janelas", () => {
    document.querySelectorAll(".modal-box").forEach(box => {
        const modal = box.parentElement
        let y0 = null
        let dy = 0

        box.addEventListener("touchstart", (e) => {
            y0 = null
            if (window.matchMedia("(min-width:640px)").matches) return
            if (e.touches.length !== 1) return
            if (e.touches[0].clientY - box.getBoundingClientRect().top > 44) return // só a zona da barrinha
            y0 = e.touches[0].clientY
            dy = 0
            box.style.transition = "none"
        }, { passive: true })

        box.addEventListener("touchmove", (e) => {
            if (y0 === null) return
            dy = Math.max(0, e.touches[0].clientY - y0)
            box.style.transform = "translateY(" + dy + "px)"
            e.preventDefault()
        }, { passive: false })

        const soltar = () => {
            if (y0 === null) return
            const fechar = dy > 110
            y0 = null
            box.style.transition = "transform .22s var(--ease)"
            box.style.transform = fechar ? "translateY(100%)" : ""
            setTimeout(() => {
                if (fechar) modal.dispatchEvent(new MouseEvent("click", { bubbles: true })) // usa o fechar de cada janela
                box.style.transition = ""
                box.style.transform = ""
            }, 220)
        }
        box.addEventListener("touchend", soltar)
        box.addEventListener("touchcancel", soltar)
    })
})

// ---------- Aviso de nova versão ----------
uiSeguro("versao", () => {
    if (!("serviceWorker" in navigator)) return
    const tinhaControle = !!navigator.serviceWorker.controller
    navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!tinhaControle) return // primeira instalação: não há o que atualizar
        uiToast("Nova versão do app disponível", "ok", {
            acao: "Atualizar",
            duracao: 30000,
            aoClicar: () => location.reload()
        })
    })
    // ao voltar para o app, procura uma versão nova
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) return
        navigator.serviceWorker.getRegistration().then(r => { if (r) r.update() }).catch(() => {})
    })
})

// ---------- Atalhos do app (segurar o ícone no celular) ----------
function uiExecutarAcao(acao) {
    if (acao === "ponto") {
        mostrarAbaApp("ponto")
    } else if (acao === "nota") {
        mostrarAbaApp("bloco")
        abrirEditor(null)
    } else if (acao === "lancamento") {
        mostrarAbaApp("carteira")
        abrirModalLanc("saida", null)
    }
}

uiSeguro("atalhos", () => {
    const acao = new URLSearchParams(location.search).get("acao")
    if (!acao) return
    history.replaceState(null, "", location.pathname) // tira o ?acao= do endereço

    // se o app já abriu, executa direto; senão espera o login terminar
    if (document.getElementById("tela-app").classList.contains("ativa")) {
        setTimeout(() => uiExecutarAcao(acao), 400)
        return
    }
    let pendente = acao
    const abrir = window.abrirApp
    window.abrirApp = function () {
        const r = abrir.apply(this, arguments)
        if (pendente) {
            const a = pendente
            pendente = null
            setTimeout(() => uiExecutarAcao(a), 400)
        }
        return r
    }
})
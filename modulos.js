// ============================================================
// MANIFESTO DE MÓDULOS — fonte única da lista de abas do admin
// ------------------------------------------------------------
// Usado por config-loja.js (admin da loja) e por admin.html
// (Painel de Aluguéis, no editor de abas da loja).
//
// Pra criar uma aba nova: adicione UMA linha aqui. Ela precisa ter
// uma <section id="secao-{id}"> correspondente no admin-loja.html.
//
//   requer:       nome de uma flag de MODO_LOJA (ex: usaMesa)
//   requerModulo: nome de uma flag de MODULOS_ATIVOS (ex: agendamento)
//   posicao:      "nav" (barra de baixo) ou "menu" (menu lateral)
//
// Atribuição em window (não const) de propósito: o roteador-loja.js
// pode carregar este arquivo uma segunda vez, e const redeclarado
// quebraria.
// ============================================================
window.ABAS_ADMIN_DEFINICAO = [
    { id: "garcom", label: "Garçom", icone: "fa-bell-concierge", posicao: "nav", requer: "usaMesa", bolinha: "bolinha-garcom" },
    { id: "mesas", label: "Mesas", icone: "fa-chair", posicao: "nav", requer: "usaMesa", bolinha: "bolinha-mesas" },
    { id: "historico-delivery", label: "Delivery", icone: "fa-motorcycle", posicao: "nav", requer: "usaDelivery", bolinha: "bolinha-historico-delivery" },
    { id: "encomendas", label: "Encomendas", icone: "fa-cake-candles", posicao: "nav", requer: "usaEncomenda" },
    { id: "produtos", label: "Produtos", icone: "fa-utensils", posicao: "nav", requer: null },
    { id: "agendamentos", label: "Agendamentos", icone: "fa-calendar-check", posicao: "nav", requerModulo: "agendamento" },
    { id: "locacoes", label: "Locações", icone: "fa-dolly", posicao: "nav", requerModulo: "locacao" },
    { id: "cadastros", label: "Cadastros", icone: "fa-table-list", posicao: "nav", requerModulo: "cadastros" },
    { id: "historico-mesa", label: "Histórico Mesa", icone: "fa-receipt", posicao: "menu", requer: "usaMesa" },
    { id: "dashboard", label: "Dashboard", icone: "fa-gauge", posicao: "menu", requer: null },
    { id: "loja", label: "Dados da loja", icone: "fa-store", posicao: "menu", requer: null },
]


// ============================================================
// MÓDULOS DO WIZARD "NOVA LOJA" (passo 4 do admin.html)
// ------------------------------------------------------------
//   checkboxId:   id do checkbox gerado no wizard (o botão "Criar loja"
//                 lê esses ids, então não renomear sem ajustar lá)
//   nichos:       nichos em que o cartão aparece
//   recomendadoEm: nichos em que ele já vem marcado e com a etiqueta
//                 "Recomendado" (nos demais, "Opcional")
// ============================================================
//   modoLoja:      flags de modo_loja que o módulo liga (ex: usaMesa)
//   modulosAtivos: flags de modulos_ativos que o módulo liga (ex: locacao)
//   nichosEdicao:  (opcional) nichos em que o módulo vale no "Editar loja".
//                  Sem ele, vale o mesmo "nichos" do wizard.
window.MODULOS_WIZARD = [
    { checkboxId: "nl-modo-delivery", rotulo: "Delivery", desc: "Cliente pede e recebe em casa.", nichos: ["catalogo"], recomendadoEm: ["catalogo"], modoLoja: ["permiteDelivery", "usaDelivery"] },
    { checkboxId: "nl-modo-retirada", rotulo: "Retirada", desc: "Cliente busca o pedido no balcão.", nichos: ["catalogo"], recomendadoEm: ["catalogo"], modoLoja: ["permiteRetirada"] },
    { checkboxId: "nl-modo-mesa", rotulo: "Mesa", desc: "Atendimento com QR Code na mesa (modo garçom).", nichos: ["catalogo"], recomendadoEm: [], modoLoja: ["usaMesa"], modulosAtivos: ["mesa"] },
    { checkboxId: "nl-modo-encomenda", rotulo: "Encomenda", desc: "Pedidos programados com antecedência (ex: bolos, festas).", nichos: ["catalogo"], recomendadoEm: [], modoLoja: ["usaEncomenda"], modulosAtivos: ["encomenda"] },
    { checkboxId: "nl-modulo-agendamento", rotulo: "Agendamentos", desc: "Aba no admin pra controlar horários marcados.", nichos: ["agendamento"], nichosEdicao: ["catalogo", "agendamento", "hospedagem"], recomendadoEm: ["agendamento"], modulosAtivos: ["agendamento"] },
    { checkboxId: "nl-modulo-agendamento-self", rotulo: "Cliente agenda sozinho", desc: "O cliente escolhe o horário direto pelo site, sem precisar chamar no WhatsApp.", nichos: ["agendamento"], recomendadoEm: [], modulosAtivos: ["agendamento_self_service"] },
    { checkboxId: "nl-modulo-locacao", rotulo: "Locações", desc: "Aba no admin pra controlar aluguel de itens (ex: equipamento, roupa de festa).", nichos: ["catalogo", "agendamento", "hospedagem"], nichosEdicao: ["catalogo", "agendamento", "hospedagem"], recomendadoEm: [], modulosAtivos: ["locacao"] },
    { checkboxId: "nl-modulo-cadastros", rotulo: "Cadastros personalizados", desc: "Aba no admin com listas e formulários configurados pela plataforma (ex: estoque, endereços).", nichos: ["catalogo", "agendamento", "hospedagem"], nichosEdicao: ["catalogo", "agendamento", "hospedagem"], recomendadoEm: [], modulosAtivos: ["cadastros"] },
]


// ============================================================
// BASE DE CADA NICHO + MONTAGEM DE modo_loja / modulos_ativos
// ------------------------------------------------------------
// O nicho define o ponto de partida (ex: Hotel/Pousada liga usaQuarto e
// mantém o carrinho). Depois, cada módulo marcado liga as flags dele,
// desde que pertença ao nicho escolhido. Módulo de outro nicho é
// ignorado, mesmo que o checkbox tenha sobrado marcado.
// locacao_self_service fica sempre false: ainda não existe tela pública
// de solicitação de locação.
// ============================================================
window.NICHOS_BASE = {
    catalogo: { modoLoja: {}, modulosAtivos: { catalogo: true, pedido_carrinho: true } },
    agendamento: { modoLoja: {}, modulosAtivos: {} },
    hospedagem: { modoLoja: { usaQuarto: true }, modulosAtivos: { catalogo: true, pedido_carrinho: true } },
}

window.montarModoEModulos = function (nicho, estaMarcado, campoNichos) {
    const base = (window.NICHOS_BASE || {})[nicho] || { modoLoja: {}, modulosAtivos: {} }

    const modoLoja = {
        permiteDelivery: false, usaDelivery: false, permiteRetirada: false, usaMesa: false, usaEncomenda: false,
        ...base.modoLoja
    }
    const modulosAtivos = {
        catalogo: false, pedido_carrinho: false, mesa: false, encomenda: false,
        agendamento: false, agendamento_self_service: false,
        locacao: false, locacao_self_service: false,
        cadastros: false,
        ...base.modulosAtivos
    }

    ;(window.MODULOS_WIZARD || []).forEach(m => {
        const nichosDoModulo = m[campoNichos || "nichos"] || m.nichos
        if (!nichosDoModulo.includes(nicho) || !estaMarcado(m)) return
        ;(m.modoLoja || []).forEach(flag => { modoLoja[flag] = true })
        ;(m.modulosAtivos || []).forEach(flag => { modulosAtivos[flag] = true })
    })

    return { modoLoja, modulosAtivos }
}
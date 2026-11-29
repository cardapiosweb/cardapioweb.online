import { createClient } from '@supabase/supabase-js'

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

// Lista todos os arquivos de um prefixo do Storage, entrando nas subpastas
// (no Supabase, pasta aparece na listagem com id nulo).
async function listarArquivosRecursivo(prefixo) {
  const caminhos = []
  let offset = 0
  while (true) {
    const { data, error } = await supabaseAdmin.storage.from('midia').list(prefixo, { limit: 100, offset })
    if (error) throw error
    if (!data || !data.length) break
    for (const item of data) {
      if (item.id) caminhos.push(`${prefixo}/${item.name}`)
      else caminhos.push(...await listarArquivosRecursivo(`${prefixo}/${item.name}`))
    }
    if (data.length < 100) break
    offset += 100
  }
  return caminhos
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Método não permitido' })

  // Reconfirma que quem está chamando é um fundador ativo — mesma
  // checagem que /api/admins.js já faz, nunca confia só na interface.
  const token = (req.headers.authorization || '').replace('Bearer ', '')
  const { data: { user }, error: erroToken } = await supabaseAdmin.auth.getUser(token)
  if (erroToken || !user) return res.status(401).json({ ok: false, erro: 'Não autenticado' })

  const { data: admin } = await supabaseAdmin
    .from('admins_plataforma')
    .select('role, ativo')
    .eq('user_id', user.id)
    .maybeSingle()

  if (!admin || !admin.ativo || admin.role !== 'fundador') {
    return res.status(403).json({ ok: false, erro: 'Só o fundador pode apagar lojas' })
  }

  const { lojaId, nomeConfirmado } = req.body
  if (!lojaId || !nomeConfirmado) return res.status(400).json({ ok: false, erro: 'Dados incompletos' })

  const { data: loja, error: erroLoja } = await supabaseAdmin
    .from('lojas')
    .select('id, nome, owner_user_id')
    .eq('id', lojaId)
    .maybeSingle()

  if (erroLoja || !loja) return res.status(404).json({ ok: false, erro: 'Loja não encontrada' })
  if (loja.nome !== nomeConfirmado) {
    return res.status(400).json({ ok: false, erro: 'Nome de confirmação não confere' })
  }

  const erros = []

  // 1) A loja em si. As tabelas filhas (produtos, pedidos, domínios etc.)
  //    saem junto por ON DELETE CASCADE, e as assinaturas ficam com
  //    loja_id nulo (ON DELETE SET NULL), mantendo o histórico financeiro.
  //    Vem ANTES de apagar o login do lojista, já que owner_user_id é FK
  //    para auth.users: apagar o usuário primeiro, com a loja ainda
  //    referenciando ele, é rejeitado pelo Postgres (erro genérico
  //    "Database error deleting user" do GoTrue).
  //    Se falhar aqui, para tudo: nada foi apagado (nem arquivos do Storage).
  const { error: erroDelete } = await supabaseAdmin.from('lojas').delete().eq('id', lojaId)
  if (erroDelete) {
    return res.status(500).json({ ok: false, erros: [`lojas: ${erroDelete.message}`] })
  }

  // 2) Storage — tudo salvo sob o prefixo `{lojaId}/...` (logo, banner,
  //    fotos de produto, referência de encomenda), incluindo subpastas.
  //    Cascade não alcança o Storage, por isso continua sendo feito aqui.
  try {
    const caminhos = await listarArquivosRecursivo(lojaId)
    for (let i = 0; i < caminhos.length; i += 500) {
      const { error } = await supabaseAdmin.storage.from('midia').remove(caminhos.slice(i, i + 500))
      if (error) erros.push(`storage: ${error.message}`)
    }
  } catch (err) {
    erros.push(`storage: ${err.message}`)
  }

  // 6) Só agora, com a loja já removida, apaga a conta de login do
  //    lojista (se existir e não for compartilhada com outra loja)
  if (!erroDelete && loja.owner_user_id) {
    const { data: outrasLojas } = await supabaseAdmin.from('lojas').select('id').eq('owner_user_id', loja.owner_user_id).neq('id', lojaId)
    if (!outrasLojas || outrasLojas.length === 0) {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(loja.owner_user_id)
      if (error) erros.push(`login do lojista: ${error.message}`)
    }
  }

  return res.status(200).json({ ok: erros.length === 0, erros })
}
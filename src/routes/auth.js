const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db } = require('../db/database');
const auth = require('../middleware/auth');

router.post('/login', (req, res) => {
  const { email, senha } = req.body;
  if (!email || !senha) return res.status(400).json({ erro: 'Email e senha obrigatórios' });
  const admin = db.prepare('SELECT * FROM admins WHERE email=? AND ativo=1').get(email.toLowerCase().trim());
  if (!admin || !bcrypt.compareSync(senha, admin.senha_hash))
    return res.status(401).json({ erro: 'Credenciais inválidas' });
  const token = jwt.sign({ id: admin.id, nome: admin.nome, email: admin.email }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.json({ ok: true, token, admin: { id: admin.id, nome: admin.nome, email: admin.email } });
});

router.get('/me', auth, (req, res) => res.json({ admin: req.admin }));

router.get('/admins', auth, (req, res) => {
  res.json(db.prepare('SELECT id,nome,email,ativo,criado_em FROM admins ORDER BY id').all());
});

router.post('/admins', auth, (req, res) => {
  const { nome, email, senha } = req.body;
  if (!nome || !email || !senha) return res.status(400).json({ erro: 'nome, email e senha obrigatórios' });
  try {
    const r = db.prepare('INSERT INTO admins (nome,email,senha_hash) VALUES (?,?,?)').run(nome, email.toLowerCase(), bcrypt.hashSync(senha, 10));
    res.json({ ok: true, id: r.lastInsertRowid });
  } catch { res.status(409).json({ erro: 'Email já cadastrado' }); }
});

router.put('/admins/:id', auth, (req, res) => {
  const a = db.prepare('SELECT * FROM admins WHERE id=?').get(req.params.id);
  if (!a) return res.status(404).json({ erro: 'Não encontrado' });
  const { nome, email, senha, ativo } = req.body;
  db.prepare('UPDATE admins SET nome=?,email=?,senha_hash=?,ativo=? WHERE id=?')
    .run(nome||a.nome, email?email.toLowerCase():a.email, senha?bcrypt.hashSync(senha,10):a.senha_hash, ativo!==undefined?(ativo?1:0):a.ativo, a.id);
  res.json({ ok: true });
});

module.exports = router;

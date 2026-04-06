require('dotenv').config();
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const { init } = require('./db/database');
const authRoutes        = require('./routes/auth');
const webhookRoutes     = require('./routes/webhooks');
const dashboardRoutes   = require('./routes/dashboard');
const crudRoutes        = require('./routes/crud');
const integracoesRoutes = require('./routes/integracoes');

const app  = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan('combined'));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use('/api/auth/login', rateLimit({ windowMs: 15*60*1000, max: 20 }));
app.use('/api/webhooks',   rateLimit({ windowMs: 60*1000, max: 500 }));

app.use('/css', express.static(path.join(__dirname, '../public/css')));
app.use('/js',  express.static(path.join(__dirname, '../public/js')));

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth',        authRoutes);
app.use('/api/webhooks',    webhookRoutes);
app.use('/api/dashboard',   dashboardRoutes);
app.use('/api/integracoes', integracoesRoutes);
app.use('/api',             crudRoutes);

app.get('/login', (req, res) => res.sendFile(path.join(__dirname, '../public/login.html')));

app.get('/:slug([a-z0-9]+)', (req, res) => {
  const { db } = require('./db/database');
  const v = db.prepare('SELECT id FROM vendedores WHERE slug=? AND ativo=1').get(req.params.slug);
  if (!v) return res.redirect('/login');
  res.sendFile(path.join(__dirname, '../public/vendedor.html'));
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, '../public/index.html')));
app.get('*', (req, res) => res.redirect('/login'));

app.use((err, req, res, next) => {
  console.error('Erro na rota:', req.method, req.path, err.message);
  res.status(500).json({ erro: 'Erro interno do servidor' });
});

init();
app.listen(PORT, () => console.log(`Dashboard v2 rodando na porta ${PORT}`));

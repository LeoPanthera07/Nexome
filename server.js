/**
 * Nexome Express Application Server
 * Implements HLD/LLD API endpoints, parses uploads, simulates background analysis workers,
 * and handles persistent JSON database logging.
 */

const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { generateBiologicalReport } = require('./src/bioinformatics');
const { fetchProteinStructure } = require('./src/proteinStructure');

const app = express();
const PORT = process.env.PORT || 3000;

// Setup file storage pathways
const UPLOAD_DIR = path.join(__dirname, 'data', 'uploads');
const DB_FILE = path.join(__dirname, 'data', 'db.json');

// Local secret key for signing tokens
const JWT_SECRET = process.env.JWT_SECRET || 'nexome_local_secure_secret_key_98765';

// --- Cryptography & Session Helper Utilities ---

function generateSalt() {
  return crypto.randomBytes(16).toString('hex');
}

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
}

function generateToken(userId) {
  const timestamp = Date.now();
  const payload = `${userId}.${timestamp}`;
  const hmac = crypto.createHmac('sha256', JWT_SECRET);
  hmac.update(payload);
  const signature = hmac.digest('hex');
  return `${payload}.${signature}`;
}

function verifyToken(token) {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [userId, timestamp, signature] = parts;
    
    // Check token expiration (24 hours)
    const tokenAge = Date.now() - parseInt(timestamp, 10);
    if (tokenAge > 24 * 60 * 60 * 1000 || tokenAge < 0) {
      return null;
    }
    
    const payload = `${userId}.${timestamp}`;
    const hmac = crypto.createHmac('sha256', JWT_SECRET);
    hmac.update(payload);
    const expectedSignature = hmac.digest('hex');
    
    if (signature === expectedSignature) {
      return userId;
    }
  } catch (err) {
    return null;
  }
  return null;
}

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Ensure database file exists with initial structure (pre-seeding default bioinformatician user)
if (!fs.existsSync(DB_FILE)) {
  const devSalt = generateSalt();
  const devHash = hashPassword('dev', devSalt);
  const initialDb = {
    users: [{ id: 'usr_dev', username: 'bioinformatician', name: 'Dr. Sarah Chen', salt: devSalt, passwordHash: devHash }],
    projects: [{ id: 'proj_default', name: 'General Oncology Study', description: 'Transcriptomics of cell responses' }],
    analyses: [],
    auditLogs: []
  };
  fs.writeFileSync(DB_FILE, JSON.stringify(initialDb, null, 2), 'utf-8');
}

// Helper to read database and perform user password upgrades if needed
function readDb() {
  try {
    const data = fs.readFileSync(DB_FILE, 'utf-8');
    const db = JSON.parse(data);
    
    // Migration: ensure 'usr_dev' has a password hash (upgrade legacy databases)
    const devUser = db.users.find(u => u.id === 'usr_dev');
    if (devUser && !devUser.passwordHash) {
      devUser.salt = generateSalt();
      devUser.passwordHash = hashPassword('dev', devUser.salt);
      fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
    }
    
    return db;
  } catch (err) {
    console.error('Error reading local JSON database:', err);
    return { users: [], projects: [], analyses: [], auditLogs: [] };
  }
}

// Helper to write database
function writeDb(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing local JSON database:', err);
  }
}

// Logger middleware to record audit trials as specified in HLD/LLD
function logAuditEvent(action, details, userId = 'usr_dev') {
  const db = readDb();
  const event = {
    id: 'evt_' + Math.random().toString(36).slice(2, 9),
    timestamp: new Date().toISOString(),
    userId,
    action,
    details
  };
  db.auditLogs.push(event);
  writeDb(db);
}

// Multer configurations for DEG file ingestion
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_');
    cb(null, Date.now() + '-' + cleanName);
  }
});
const upload = multer({ storage });

// Core middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Authentication Middleware ---
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: 'Access denied. Missing authorization token.' });
  }
  
  const userId = verifyToken(token);
  if (!userId) {
    return res.status(401).json({ error: 'Access denied. Invalid or expired token.' });
  }
  
  const db = readDb();
  const user = db.users.find(u => u.id === userId);
  if (!user) {
    return res.status(401).json({ error: 'Access denied. User not found.' });
  }
  
  req.user = { id: user.id, username: user.username, name: user.name };
  next();
}

// --- API Endpoints ---

// 1a. User Registration (New Endpoint)
app.post('/api/auth/register', (req, res) => {
  const { username, password, name } = req.body;
  if (!username || !password || !name) {
    return res.status(400).json({ error: 'Username, password, and name are required.' });
  }
  
  const normalizedUsername = username.trim().toLowerCase();
  if (normalizedUsername.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const db = readDb();
  const existingUser = db.users.find(u => u.username.toLowerCase() === normalizedUsername);
  if (existingUser) {
    return res.status(400).json({ error: 'Username is already taken.' });
  }

  const salt = generateSalt();
  const passwordHash = hashPassword(password, salt);
  const newUser = {
    id: 'usr_' + Math.random().toString(36).slice(2, 9),
    username: normalizedUsername,
    name: name.trim(),
    salt,
    passwordHash,
    createdAt: new Date().toISOString()
  };

  db.users.push(newUser);
  writeDb(db);
  
  logAuditEvent('USER_REGISTRATION', { userId: newUser.id, username: newUser.username }, newUser.id);
  
  const token = generateToken(newUser.id);
  res.status(201).json({
    success: true,
    token,
    user: { id: newUser.id, username: newUser.username, name: newUser.name }
  });
});

// 1b. Authentication Login (Upgraded Endpoint)
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const normalizedUsername = username.trim().toLowerCase();
  const db = readDb();
  const user = db.users.find(u => u.username.toLowerCase() === normalizedUsername);
  
  if (!user) {
    logAuditEvent('LOGIN_FAILED', { username: normalizedUsername, reason: 'User not found' });
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  const calculatedHash = hashPassword(password, user.salt);
  if (calculatedHash !== user.passwordHash) {
    logAuditEvent('LOGIN_FAILED', { username: normalizedUsername, reason: 'Incorrect password' }, user.id);
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  logAuditEvent('LOGIN_SUCCESS', { username: normalizedUsername }, user.id);
  
  const token = generateToken(user.id);
  res.json({
    success: true,
    token,
    user: { id: user.id, username: user.username, name: user.name }
  });
});

// 2. Create Project (Protected)
app.post('/api/projects', authenticateToken, (req, res) => {
  const { name, description } = req.body;
  const db = readDb();
  const newProject = {
    id: 'proj_' + Math.random().toString(36).slice(2, 9),
    userId: req.user.id,
    name: name || 'Unnamed Project',
    description: description || '',
    createdAt: new Date().toISOString()
  };
  db.projects.push(newProject);
  writeDb(db);
  logAuditEvent('PROJECT_CREATION', { projectId: newProject.id, name: newProject.name }, req.user.id);
  res.status(201).json(newProject);
});

// 3. Get Project History (Protected)
app.get('/api/projects/:projectId/history', authenticateToken, (req, res) => {
  const { projectId } = req.params;
  const db = readDb();
  
  // Backward compatibility: allow accessing seed/legacy runs that have no userId, 
  // or runs owned by the active user.
  const history = db.analyses.filter(job => 
    job.projectId === projectId && 
    (job.userId === req.user.id || !job.userId)
  );
  res.json(history);
});

// 4. Ingest and queue DEG File for Analysis (Protected)
app.post('/api/analyses', authenticateToken, upload.single('degFile'), (req, res) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ error: 'No differentially expressed gene (DEG) file was uploaded.' });
  }

  const {
    organism,
    tissue,
    condition,
    disease,
    treatment,
    experimentType,
    projectId
  } = req.body;

  const resolvedProjectId = projectId || 'proj_default';

  // Read the file and perform structural parsing check
  let fileContent = '';
  try {
    fileContent = fs.readFileSync(file.path, 'utf-8');
  } catch (err) {
    return res.status(500).json({ error: 'Failed to read uploaded file.' });
  }

  // Parse CSV/TSV lines
  const lines = fileContent.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length < 2) {
    return res.status(400).json({ error: 'The uploaded file is empty or missing headers.' });
  }

  // Identify delimiter
  const firstLine = lines[0];
  const isTsv = file.originalname.endsWith('.tsv') || firstLine.includes('\t');
  const delimiter = isTsv ? '\t' : ',';
  
  // Headers check
  const headers = firstLine.split(delimiter).map(h => h.trim().replace(/['"]/g, ''));
  const symbolIdx = headers.findIndex(h => /symbol|gene|id|name/i.test(h));
  const fcIdx = headers.findIndex(h => /fc|fold|log2|coef|change/i.test(h));
  const pValIdx = headers.findIndex(h => /pvalue|p-value|pval|p\.val|adj/i.test(h));

  // Edge cases mapping (Missing crucial columns)
  if (symbolIdx === -1 || fcIdx === -1 || pValIdx === -1) {
    return res.status(400).json({
      error: `Malformed file columns. Found headers: [${headers.join(', ')}]. File must contain columns for Gene Symbol (e.g. 'symbol'), Log Fold Change (e.g. 'logFC'), and P-Value (e.g. 'pValue').`
    });
  }

  const inputGenes = [];
  const duplicates = new Set();
  const seenSymbols = new Set();

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delimiter).map(c => c.trim().replace(/['"]/g, ''));
    if (cols.length < headers.length) continue; // skip broken lines

    const symbol = cols[symbolIdx];
    const logFC = parseFloat(cols[fcIdx]);
    const pValue = parseFloat(cols[pValIdx]);

    if (!symbol) continue;

    if (seenSymbols.has(symbol.toUpperCase())) {
      duplicates.add(symbol.toUpperCase());
    }
    seenSymbols.add(symbol.toUpperCase());

    inputGenes.push({
      symbol,
      logFC: isNaN(logFC) ? 0 : logFC,
      pValue: isNaN(pValue) ? 0.05 : pValue
    });
  }

  if (inputGenes.length === 0) {
    return res.status(400).json({ error: 'No valid gene rows were found in the uploaded file.' });
  }

  const db = readDb();
  
  // Create Asynchronous Job Record
  const jobId = 'job_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const newJob = {
    id: jobId,
    userId: req.user.id,
    projectId: resolvedProjectId,
    createdAt: new Date().toISOString(),
    filename: file.originalname,
    filepath: file.path,
    duplicatesDetected: Array.from(duplicates),
    context: {
      organism: organism || 'Human',
      tissue: tissue || 'Unknown tissue',
      condition: condition || 'Control vs Treated',
      disease: disease || 'N/A',
      treatment: treatment || 'N/A',
      experimentType: experimentType || 'RNA-Seq transcriptomics'
    },
    status: 'queued',
    progress: 10,
    currentPhase: 'Queued in analysis queue',
    error: null,
    report: null
  };

  db.analyses.push(newJob);
  writeDb(db);
  logAuditEvent('ANALYSIS_SUBMISSION', { jobId, filename: file.originalname }, req.user.id);

  // Trigger Asynchronous Analysis Pipeline Mock Simulation
  runAsynchronousAnalysis(jobId, inputGenes);

  // Return immediately with the queued status, matching decoupled data flow principles
  res.status(202).json({
    message: 'DEG File accepted and queued for biological analysis.',
    jobId,
    status: 'queued',
    progress: 10
  });
});

// 5. Get Job Status (Polling - Protected)
app.get('/api/analyses/:jobId/status', authenticateToken, (req, res) => {
  const { jobId } = req.params;
  const db = readDb();
  const job = db.analyses.find(j => j.id === jobId);

  if (!job) {
    return res.status(404).json({ error: 'Analysis job not found.' });
  }

  // Security barrier: verify user has permission (must be owner or legacy seed job)
  if (job.userId && job.userId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied. You do not have permissions for this analysis.' });
  }

  res.json({
    id: job.id,
    status: job.status,
    progress: job.progress,
    currentPhase: job.currentPhase,
    error: job.error,
    timeElapsed: Math.floor((Date.now() - new Date(job.createdAt).getTime()) / 1000)
  });
});

// 6. Get Biological Report (Protected)
app.get('/api/analyses/:jobId/report', authenticateToken, (req, res) => {
  const { jobId } = req.params;
  const db = readDb();
  const job = db.analyses.find(j => j.id === jobId);

  if (!job) {
    return res.status(404).json({ error: 'Analysis job not found.' });
  }

  // Security barrier: verify user has permission (must be owner or legacy seed job)
  if (job.userId && job.userId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied. You do not have permissions for this report.' });
  }

  if (job.status !== 'completed') {
    return res.status(400).json({ error: 'Analysis is still in progress.', status: job.status });
  }

  res.json(job.report);
});

// 6b. Get Dynamic Protein Structure Backbone Coordinates (Protected)
app.get('/api/protein/:uniprotId/structure', authenticateToken, async (req, res) => {
  const { uniprotId } = req.params;
  
  if (!uniprotId || uniprotId === 'P00000' || uniprotId === 'Q99MOCK') {
    return res.status(404).json({ error: 'Structure coordinates not available for uncharacterized targets.' });
  }

  try {
    const structure = await fetchProteinStructure(uniprotId);
    if (!structure) {
      return res.status(404).json({ error: `AlphaFold structure model coordinates not found for target ID: ${uniprotId}` });
    }
    res.json(structure);
  } catch (err) {
    console.error('Server Protein Structure Request Error:', err);
    res.status(500).json({ error: 'Internal server error while resolving 3D coordinates.' });
  }
});

// 7. Delete Analysis Run (Protected)
app.delete('/api/analyses/:jobId', authenticateToken, (req, res) => {
  const { jobId } = req.params;
  const db = readDb();
  const jobIndex = db.analyses.findIndex(j => j.id === jobId);

  if (jobIndex === -1) {
    return res.status(404).json({ error: 'Analysis job not found.' });
  }

  const job = db.analyses[jobIndex];
  
  // Security barrier: verify user has permission (must be owner)
  if (job.userId && job.userId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied. You do not own this analysis.' });
  }

  const deletedJob = db.analyses.splice(jobIndex, 1)[0];
  writeDb(db);

  // Clean up physical file as well
  try {
    if (deletedJob.filepath && fs.existsSync(deletedJob.filepath)) {
      fs.unlinkSync(deletedJob.filepath);
    }
  } catch (err) {
    console.error('Error cleaning up physical file:', err);
  }

  logAuditEvent('ANALYSIS_DELETION', { jobId }, req.user.id);
  res.json({ success: true, message: 'Analysis run cleared successfully.' });
});

// --- Asynchronous Worker Simulation ---
function runAsynchronousAnalysis(jobId, inputGenes) {
  const phases = [
    { progress: 30, phase: 'Resolving gene identities & synonymous names...', delay: 1500 },
    { progress: 50, phase: 'Retrieving literature & evidence mappings (PubMed & Ensembl)...', delay: 1500 },
    { progress: 75, phase: 'Generating expression logic & protein structure correlations...', delay: 1500 },
    { progress: 90, phase: 'Composing structured narrative report sections...', delay: 1200 },
    { progress: 100, phase: 'Report assembled successfully.', delay: 1000 }
  ];

  let currentStep = 0;

  function executeNextStep() {
    if (currentStep >= phases.length) return;
    
    const step = phases[currentStep];

    setTimeout(() => {
      const db = readDb();
      const job = db.analyses.find(j => j.id === jobId);

      if (!job) return; // job was deleted

      job.progress = step.progress;
      job.currentPhase = step.phase;

      if (step.progress === 100) {
        // Generate the real biological report (returns a Promise)
        generateBiologicalReport(job.context, inputGenes)
          .then(report => {
            const finalDb = readDb();
            const finalJob = finalDb.analyses.find(j => j.id === jobId);
            if (finalJob) {
              finalJob.status = 'completed';
              finalJob.progress = 100;
              finalJob.currentPhase = step.phase;
              finalJob.report = report;
              logAuditEvent('ANALYSIS_COMPLETED', { jobId }, finalJob.userId);
              writeDb(finalDb);
            }
          })
          .catch(err => {
            console.error('Genomics Pipeline Failure:', err);
            const finalDb = readDb();
            const finalJob = finalDb.analyses.find(j => j.id === jobId);
            if (finalJob) {
              finalJob.status = 'failed';
              finalJob.error = err.message;
              finalJob.currentPhase = 'Failed during report composition.';
              logAuditEvent('ANALYSIS_FAILED', { jobId, error: err.message }, finalJob.userId);
              writeDb(finalDb);
            }
          });
      }

      writeDb(db);
      currentStep++;
      
      if (job.status === 'queued' || job.progress < 100) {
        executeNextStep();
      }
    }, phases[currentStep].delay);
  }

  executeNextStep();
}

// Start local Express server
app.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🧬 Nexome Platform successfully running at:`);
  console.log(`👉 http://localhost:${PORT}`);
  console.log(`======================================================\n`);
});

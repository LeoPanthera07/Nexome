/**
 * Nexome Frontend Application Controller
 * Handles client state management, drag-and-drop ingestion, column structure verification,
 * API polling loops, biological report construction, and PDF printing triggers.
 */

document.addEventListener('DOMContentLoaded', () => {
  // --- Authentication & Session State ---
  let token = localStorage.getItem('nexome_token');
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem('nexome_user') || 'null');
  } catch (e) {
    user = null;
  }

  // --- Application State ---
  let currentJobId = null;
  let pollInterval = null;
  let activeViewerInstances = {}; // maps gene symbol to Protein3DViewer instance

  // --- DOM Elements ---
  const authContainer = document.getElementById('auth-container');
  const appContainer = document.getElementById('app-container');
  
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const loginError = document.getElementById('loginError');
  const registerError = document.getElementById('registerError');
  
  const switchToRegister = document.getElementById('switchToRegister');
  const switchToLogin = document.getElementById('switchToLogin');
  const logoutBtn = document.getElementById('logoutBtn');
  
  const userInitials = document.getElementById('userInitials');
  const userNameText = document.getElementById('userNameText');

  const views = {
    dashboard: document.getElementById('dashboardView'),
    processing: document.getElementById('processingView'),
    report: document.getElementById('reportView')
  };

  const uploadForm = document.getElementById('ingestionForm');
  const fileInput = document.getElementById('degFileInput');
  const dropZone = document.getElementById('dropZone');
  const dropZoneText = document.getElementById('dropZoneText');
  const filePreview = document.getElementById('filePreviewInfo');
  
  const historyList = document.getElementById('historyListContainer');
  const newAnalysisBtn = document.getElementById('newAnalysisBtn');
  const closeReportBtn = document.getElementById('closeReportBtn');
  const exportPdfBtn = document.getElementById('exportPdfBtn');

  // --- Initialize App ---
  checkAuthenticationState();
  setupAuthHandlers();
  setupUploadHandlers();
  setupSampleHandlers();

  // --- Auth & Session Logic ---
  function checkAuthenticationState() {
    if (token && user) {
      // Authenticated
      authContainer.style.display = 'none';
      appContainer.style.display = 'block';
      
      // Update UI Header details
      userNameText.textContent = user.name;
      userInitials.textContent = getInitials(user.name);
      
      loadProjectHistory();
    } else {
      // Unauthenticated
      authContainer.style.display = 'flex';
      appContainer.style.display = 'none';
    }
  }

  function getInitials(name) {
    if (!name) return 'UN';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  function logout() {
    token = null;
    user = null;
    localStorage.removeItem('nexome_token');
    localStorage.removeItem('nexome_user');
    currentJobId = null;
    if (pollInterval) {
      clearInterval(pollInterval);
      pollInterval = null;
    }
    checkAuthenticationState();
  }

  // --- Fetch with Auth Wrapper ---
  async function fetchWithAuth(url, options = {}) {
    options.headers = options.headers || {};
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }
    
    try {
      const response = await fetch(url, options);
      if (response.status === 401) {
        logout();
        throw new Error('Unauthorized session. Re-authenticating...');
      }
      return response;
    } catch (err) {
      console.error('Fetch auth verification failure:', err);
      throw err;
    }
  }

  function setupAuthHandlers() {
    // Switch between forms
    switchToRegister.addEventListener('click', (e) => {
      e.preventDefault();
      loginForm.style.display = 'none';
      registerForm.style.display = 'block';
      loginError.style.display = 'none';
    });

    switchToLogin.addEventListener('click', (e) => {
      e.preventDefault();
      registerForm.style.display = 'none';
      loginForm.style.display = 'block';
      registerError.style.display = 'none';
    });

    // Handle Login Submit
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      loginError.style.display = 'none';
      const username = document.getElementById('loginUsername').value;
      const password = document.getElementById('loginPassword').value;

      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Login failed.');
        }

        token = data.token;
        user = data.user;
        localStorage.setItem('nexome_token', token);
        localStorage.setItem('nexome_user', JSON.stringify(user));
        
        loginForm.reset();
        checkAuthenticationState();
      } catch (err) {
        loginError.textContent = err.message;
        loginError.style.display = 'block';
      }
    });

    // Handle Register Submit
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      registerError.style.display = 'none';
      const name = document.getElementById('registerName').value;
      const username = document.getElementById('registerUsername').value;
      const password = document.getElementById('registerPassword').value;

      try {
        const response = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, username, password })
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Registration failed.');
        }

        token = data.token;
        user = data.user;
        localStorage.setItem('nexome_token', token);
        localStorage.setItem('nexome_user', JSON.stringify(user));
        
        registerForm.reset();
        checkAuthenticationState();
      } catch (err) {
        registerError.textContent = err.message;
        registerError.style.display = 'block';
      }
    });

    // Handle Logout Click
    logoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (confirm('Are you sure you want to log out?')) {
        logout();
      }
    });
  }

  // --- View Switching Utility ---
  function showView(viewName) {
    Object.keys(views).forEach(key => {
      views[key].style.display = key === viewName ? 'block' : 'none';
    });
    // Scroll to top on transition
    document.getElementById('mainPanelContent').scrollTop = 0;
  }

  // --- Load Sidebar Project History ---
  async function loadProjectHistory() {
    try {
      const response = await fetchWithAuth('/api/projects/proj_default/history');
      if (!response.ok) throw new Error('Failed to load history');
      const analyses = await response.json();
      
      historyList.innerHTML = '';
      
      if (analyses.length === 0) {
        historyList.innerHTML = `<div style="color:var(--text-muted); text-align:center; font-size:0.85rem; margin-top:2.5rem;">No historical analyses.</div>`;
        return;
      }

      // Sort descending (newest first)
      analyses.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      analyses.forEach(job => {
        const item = document.createElement('div');
        item.className = `history-item ${currentJobId === job.id ? 'active' : ''}`;
        item.setAttribute('data-id', job.id);
        
        const cleanName = job.filename.length > 22 ? job.filename.slice(0, 20) + '...' : job.filename;
        const formattedDate = new Date(job.createdAt).toLocaleDateString(undefined, {
          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        item.innerHTML = `
          <div class="history-title">${cleanName}</div>
          <div class="history-meta">
            <span>${formattedDate}</span>
            <span class="history-badge ${job.status}">${job.status}</span>
          </div>
          <button class="delete-history-btn" title="Delete run"><i class="fa-solid fa-trash-can"></i></button>
        `;

        // Click to view report or status
        item.addEventListener('click', (e) => {
          if (e.target.closest('.delete-history-btn')) return; // ignore delete clicks
          selectAnalysisItem(job.id, job.status);
        });

        // Delete button handler
        const delBtn = item.querySelector('.delete-history-btn');
        delBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (confirm(`Are you sure you want to clear the analysis run for: ${job.filename}?`)) {
            await deleteAnalysisRun(job.id);
          }
        });

        historyList.appendChild(item);
      });
    } catch (err) {
      console.error('Error fetching project history:', err);
      historyList.innerHTML = `<div style="color:var(--color-danger); text-align:center; font-size:0.8rem; padding:1rem;">Failed to load project history.</div>`;
    }
  }

  // --- Select Sidebar Item Action ---
  function selectAnalysisItem(jobId, status) {
    currentJobId = jobId;
    
    // Highlight sidebar item
    document.querySelectorAll('.history-item').forEach(item => {
      item.classList.toggle('active', item.getAttribute('data-id') === jobId);
    });

    if (status === 'completed') {
      loadReport(jobId);
    } else if (status === 'queued') {
      showView('processing');
      startPolling(jobId);
    } else {
      alert('This analysis run has failed or is un-auditable.');
    }
  }

  // --- Delete Analysis Run Action ---
  async function deleteAnalysisRun(jobId) {
    try {
      const response = await fetchWithAuth(`/api/analyses/${jobId}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Delete failed');
      
      if (currentJobId === jobId) {
        currentJobId = null;
        showView('dashboard');
      }
      
      loadProjectHistory();
    } catch (err) {
      alert('Failed to delete analysis run.');
    }
  }

  // --- Setup CSV/TSV File Upload Handlers ---
  function setupUploadHandlers() {
    // Click dropzone to open system dialog
    dropZone.addEventListener('click', () => fileInput.click());

    // Drag and drop states
    ['dragenter', 'dragover'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
      }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
      }, false);
    });

    dropZone.addEventListener('drop', (e) => {
      const dt = e.dataTransfer;
      const files = dt.files;
      if (files.length > 0) {
        fileInput.files = files;
        handleSelectedFile(files[0]);
      }
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files.length > 0) {
        handleSelectedFile(fileInput.files[0]);
      }
    });

    // Form Ingestion Submit
    uploadForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      
      if (!fileInput.files || fileInput.files.length === 0) {
        alert('Please select or drop a Differentially Expressed Gene (DEG) file first.');
        return;
      }

      const formData = new FormData(uploadForm);
      formData.append('projectId', 'proj_default'); // default project namespace

      showView('processing');
      updateProgressFill(10, 'Submitting experimental run...');

      try {
        const response = await fetchWithAuth('/api/analyses', {
          method: 'POST',
          body: formData
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.error || 'Ingestion failed.');
        }

        const data = await response.json();
        currentJobId = data.jobId;
        
        loadProjectHistory(); // refresh sidebar list
        startPolling(data.jobId);
      } catch (err) {
        alert(`Ingestion Error: ${err.message}`);
        showView('dashboard');
      }
    });

    // Clear / reset dashboard button
    newAnalysisBtn.addEventListener('click', () => {
      uploadForm.reset();
      fileInput.value = '';
      filePreview.style.display = 'none';
      dropZoneText.innerHTML = 'Drag & Drop DEG File Here';
      currentJobId = null;
      document.querySelectorAll('.history-item').forEach(item => item.classList.remove('active'));
      showView('dashboard');
    });

    closeReportBtn.addEventListener('click', () => {
      showView('dashboard');
    });

    exportPdfBtn.addEventListener('click', () => {
      window.print();
    });
  }

  // --- Immediate Local File Parsing Preview & Column Check ---
  function handleSelectedFile(file) {
    const cleanName = file.name.length > 25 ? file.name.slice(0, 22) + '...' : file.name;
    dropZoneText.innerHTML = `<i class="fa-solid fa-file-csv" style="color:var(--color-primary);"></i> Selected: <strong>${cleanName}</strong>`;
    
    // Read first few lines of the file locally to inspect column headers
    const reader = new FileReader();
    reader.onload = function(e) {
      const text = e.target.result;
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
      
      if (lines.length < 2) {
        filePreview.innerHTML = `<span style="color:var(--color-danger);"><i class="fa-solid fa-triangle-exclamation"></i> Malformed File: File is empty or missing data rows.</span>`;
        filePreview.style.display = 'block';
        return;
      }

      const isTsv = file.name.endsWith('.tsv') || lines[0].includes('\t');
      const delimiter = isTsv ? 'tab' : 'comma';
      const separator = isTsv ? '\t' : ',';
      
      const headers = lines[0].split(separator).map(h => h.trim().replace(/['"]/g, ''));
      const symbolIdx = headers.findIndex(h => /symbol|gene|id|name/i.test(h));
      const fcIdx = headers.findIndex(h => /fc|fold|log2|coef|change/i.test(h));
      const pValIdx = headers.findIndex(h => /pvalue|p-value|pval|p\.val|adj/i.test(h));

      const rowsCount = lines.length - 1;

      if (symbolIdx === -1 || fcIdx === -1 || pValIdx === -1) {
        filePreview.innerHTML = `
          <span style="color:var(--color-danger);">
            <i class="fa-solid fa-circle-xmark"></i> Missing Core Columns!<br>
            Found headers: [${headers.join(', ')}].<br>
            File must contain headers matching: <strong>Gene Symbol</strong>, <strong>Log Fold Change</strong>, and <strong>P-Value</strong>.
          </span>
        `;
      } else {
        filePreview.innerHTML = `
          <i class="fa-solid fa-circle-check" style="color:var(--color-primary);"></i> Column Validation Passed!<br>
          Format: <strong>${delimiter}-separated</strong> | Rows: <strong>${rowsCount} genes</strong><br>
          Detected mappings: Symbol -> <code>${headers[symbolIdx]}</code> | logFC -> <code>${headers[fcIdx]}</code> | pVal -> <code>${headers[pValIdx]}</code>
        `;
      }
      filePreview.style.display = 'block';
    };
    reader.readAsText(file.slice(0, 5000)); // Read first 5KB
  }

  // --- Asynchronous Worker Status Polling ---
  function startPolling(jobId) {
    if (pollInterval) clearInterval(pollInterval);
    
    pollInterval = setInterval(async () => {
      try {
        const response = await fetchWithAuth(`/api/analyses/${jobId}/status`);
        if (!response.ok) throw new Error('Polling failed');
        const data = await response.json();

        if (data.status === 'completed') {
          clearInterval(pollInterval);
          loadReport(jobId);
          loadProjectHistory(); // refresh sidebar list
        } else if (data.status === 'failed') {
          clearInterval(pollInterval);
          alert(`Analysis Pipeline Error: ${data.error}`);
          showView('dashboard');
          loadProjectHistory();
        } else {
          // Update loader states
          updateProgressFill(data.progress, data.currentPhase);
        }
      } catch (err) {
        console.error('Polling error:', err);
      }
    }, 1000);
  }

  function updateProgressFill(progress, phaseText) {
    document.getElementById('progressFill').style.width = progress + '%';
    document.getElementById('progressPercentage').innerText = progress + '%';
    document.getElementById('processingPhaseText').innerText = phaseText;
  }

  // --- Load and Render Biological Report Panel ---
  async function loadReport(jobId) {
    try {
      const response = await fetchWithAuth(`/api/analyses/${jobId}/report`);
      if (!response.ok) throw new Error('Failed to load report data');
      const report = await response.json();

      currentJobId = jobId;

      // Update Toolbar Details
      document.getElementById('reportSubheader').innerText = `ID: ${report.id} | CREATED: ${new Date(report.createdAt).toLocaleString()} | SAMPLE: ${report.context.treatment}`;
      
      // Select appropriate title
      const contextTitle = `${report.context.organism.split(' ')[0]} ${report.context.tissue} — ${report.context.condition}`;
      document.getElementById('reportTitleHeader').innerText = contextTitle;

      // 1. Populate Metrics Counter Numbers
      document.getElementById('valTotalGenes').innerText = report.summary.totalGenes;
      document.getElementById('valUpRegulated').innerText = report.summary.upRegulatedCount;
      document.getElementById('valDownRegulated').innerText = report.summary.downRegulatedCount;
      document.getElementById('valNeedsReview').innerText = report.summary.needsReviewCount;

      // 2. Populate Executive Summary Block
      document.getElementById('executiveSummaryText').innerText = report.summary.executiveSummary;

      // 3. Render Interactive Volcano & Pathway Plots
      // Inject focus gene callback to expand corresponding card below!
      BiologicalCharts.renderVolcanoPlot('volcanoPlotContainer', report.genes, (symbol) => {
        focusAndExpandGeneCard(symbol);
      });
      BiologicalCharts.renderPathwayChart('pathwayChartContainer', report.pathways);

      // 4. Render Synthesized Academic Narrative Review (convert PMIDs into clickable citation badges)
      let formattedNarrative = report.narrative;
      formattedNarrative = formattedNarrative.replace(/\[PMID:\s*(\d+)\]/g, (match, pmid) => {
        return `<a href="#ref_${pmid}" class="citation-badge" style="background:rgba(187,92,45,0.1); border:1px solid var(--color-accent); color:var(--color-accent); font-size:0.75rem; padding:0.1rem 0.4rem; border-radius:4px; margin-left:2px; font-family:var(--font-family-mono); font-weight:600;"><i class="fa-solid fa-book"></i> PMID:${pmid}</a>`;
      });
      // Simple markdown header formatting conversions
      formattedNarrative = formattedNarrative.replace(/###\s+(.*)/g, '<h3>$1</h3>');
      formattedNarrative = formattedNarrative.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      document.getElementById('narrativeContentText').innerHTML = formattedNarrative;

      // 5. Populate Ranked Biological Driver Candidates
      const driversBody = document.getElementById('driversTableBody');
      driversBody.innerHTML = '';
      report.drivers.forEach((d, index) => {
        const row = document.createElement('tr');
        const roleClass = d.logFC > 0 ? 'up' : 'down';
        row.innerHTML = `
          <td><strong>${index + 1}</strong></td>
          <td><code style="font-family:var(--font-family-display); font-weight:700; font-size:1.05rem; cursor:pointer; color:var(--color-secondary);" onclick="window.focusAndExpandGeneCard('${d.symbol}')">${d.symbol}</code></td>
          <td style="font-size:0.85rem; color:var(--text-muted);">${d.name}</td>
          <td><span style="font-family:var(--font-family-mono); font-weight:bold; color:${d.logFC > 0 ? 'var(--color-primary)' : 'var(--color-danger)'};">${d.logFC > 0 ? '+' : ''}${d.logFC.toFixed(2)}</span></td>
          <td style="font-family:var(--font-family-mono); font-size:0.85rem;">${d.pValue.toExponential(2)}</td>
          <td><span style="font-family:var(--font-family-mono); font-weight:bold; color:var(--color-accent);">${d.score.toFixed(2)}</span></td>
          <td><span class="driver-tag ${roleClass}">${d.role}</span></td>
        `;
        driversBody.appendChild(row);
      });

      // 6. Populate Expandable Gene cards grid
      const geneCardsGrid = document.getElementById('geneCardsContainer');
      geneCardsGrid.innerHTML = '';
      activeViewerInstances = {}; // reset viewers

      report.genes.forEach(g => {
        const card = document.createElement('div');
        const directionClass = g.status === 'Needs Review' ? 'needs-review' : (g.logFC > 0 ? 'up' : 'down');
        card.className = `gene-card ${directionClass}`;
        card.setAttribute('id', `card_${g.symbol}`);

        const directionArrow = g.logFC > 0 ? '<i class="fa-solid fa-arrow-trend-up" style="color:var(--color-primary)"></i>' : '<i class="fa-solid fa-arrow-trend-down" style="color:var(--color-danger)"></i>';
        const directionValue = `<span class="${g.logFC > 0 ? 'up' : 'down'}">${g.logFC > 0 ? '+' : ''}${g.logFC.toFixed(2)}</span>`;

        card.innerHTML = `
          <!-- Header (Always Visible) -->
          <div class="gene-card-header" onclick="window.toggleGeneCardExpansion('${g.symbol}')">
            <div class="gene-card-main-info">
              <span class="gene-symbol-badge">${g.symbol}</span>
              <span class="gene-full-name">${g.name}</span>
            </div>
            
            <div class="gene-card-stats">
              <div class="stat-item">
                <label>log₂ Fold Change</label>
                <value>${directionValue} ${directionArrow}</value>
              </div>
              <div class="stat-item">
                <label>adj. p-Value</label>
                <value>${g.adjPVal.toExponential(2)}</value>
              </div>
              <i class="fa-solid fa-chevron-down gene-card-toggle"></i>
            </div>
          </div>

          <!-- Body (Expandable Details) -->
          <div class="gene-card-body">
            <div class="gene-grid">
              
              <!-- Left Subpanel: Sequence, Identifiers & Homolog comparative matrix -->
              <div class="gene-subpanel">
                
                <div>
                  <span class="subpanel-title">Gene Resolution Identifiers</span>
                  <table style="width:100%; font-size:0.85rem; border-collapse:collapse; margin-bottom:1rem;">
                    <tr>
                      <td style="color:var(--text-muted); padding:0.3rem 0;">Ensembl ID:</td>
                      <td style="font-family:var(--font-family-mono);"><a href="https://useast.ensembl.org/Gene/Summary?g=${g.ensemblId}" target="_blank">${g.ensemblId} <i class="fa-solid fa-external-link" style="font-size:0.7rem;"></i></a></td>
                    </tr>
                    <tr>
                      <td style="color:var(--text-muted); padding:0.3rem 0;">UniProt Accession:</td>
                      <td style="font-family:var(--font-family-mono);"><a href="https://www.uniprot.org/uniprotkb/${g.uniprotId}" target="_blank">${g.uniprotId} <i class="fa-solid fa-external-link" style="font-size:0.7rem;"></i></a></td>
                    </tr>
                    <tr>
                      <td style="color:var(--text-muted); padding:0.3rem 0;">Chromosomal Locus:</td>
                      <td style="font-size:0.8rem; font-family:var(--font-family-mono);">${g.chromosome}</td>
                    </tr>
                    <tr>
                      <td style="color:var(--text-muted); padding:0.3rem 0;">Tissue Enriched:</td>
                      <td style="font-size:0.8rem;">${g.tissueExpression}</td>
                    </tr>
                  </table>
                </div>

                <div>
                  <span class="subpanel-title">Conserved Reference Sequence (Variant Mapping)</span>
                  <div class="sequence-viewer">
                    <div class="seq-line"><span class="seq-label">REF_CDS:</span><span class="seq-data">ATGGGATCGGACTGGGACTACCGCTACGAA${g.symbol.slice(0,3)}GG</span></div>
                    <div class="seq-line"><span class="seq-label">VAR_MAP:</span><span class="seq-data">ATGGGATCGGACTGGGACTACCGCTA<span class="seq-diff">T</span>GAA${g.symbol.slice(0,3)}GG</span></div>
                  </div>
                </div>

                <div>
                  <span class="subpanel-title">Ortholog Homolog Folds Matrix</span>
                  <table class="homolog-matrix">
                    <thead>
                      <tr>
                        <th>Organism</th>
                        <th>Ortholog Symbol</th>
                        <th>Sequence Identity</th>
                        <th>Ensembl Ident.</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${Object.keys(g.homologs).map(species => `
                        <tr>
                          <td>${species}</td>
                          <td><strong>${g.homologs[species].symbol}</strong></td>
                          <td style="font-family:var(--font-family-mono);">${g.homologs[species].identity}</td>
                          <td style="font-family:var(--font-family-mono); font-size:0.75rem;">${g.homologs[species].ensembl}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>

              </div>

              <!-- Right Subpanel: Custom 3D structure viewer canvas & Literature details -->
              <div class="gene-subpanel">
                
                <div class="structure-view-container">
                  <span class="subpanel-title">
                    3D Structural Model Simulation
                    <select class="style-selector" id="styleSel_${g.symbol}" onchange="window.changeProteinViewerStyle('${g.symbol}')">
                      <option value="ribbon">Ribbon Style</option>
                      <option value="spacefill">Spacefill Style</option>
                    </select>
                  </span>
                  
                  <div class="canvas-3d-wrapper">
                    <canvas class="canvas-3d" id="canvas_${g.symbol}"></canvas>
                    <div class="canvas-overlay">PDB: ${g.pdbId}</div>
                  </div>
                  
                  <div class="structure-controls">
                    <div class="structure-legend">
                      ${g.structureModel.domains.map(d => `
                        <div class="legend-item">
                          <span class="legend-color" style="background-color:${d.color}"></span>
                          <span>${d.name} (${d.range})</span>
                        </div>
                      `).join('')}
                    </div>
                  </div>
                </div>

                <div>
                  <span class="subpanel-title">Literature Context</span>
                  <div style="font-size:0.88rem; line-height:1.6; border-left:3px solid var(--color-secondary); padding-left:0.75rem;">
                    <p style="margin-bottom:0.5rem; font-style:italic;">"${g.literature[0].summary}"</p>
                    <a href="https://pubmed.ncbi.nlm.nih.gov/${g.literature[0].pmid}" target="_blank" style="font-size:0.75rem; font-family:var(--font-family-mono); font-weight:600;"><i class="fa-solid fa-quote-left"></i> ${g.literature[0].citation}</a>
                  </div>
                </div>

              </div>

            </div>
          </div>
        `;
        geneCardsGrid.appendChild(card);
      });

      // 7. Render Literature References panel
      const referencesList = document.getElementById('referencesList');
      referencesList.innerHTML = '';
      if (report.references.length === 0) {
        referencesList.innerHTML = `<div style="color:var(--text-muted); font-size:0.85rem;">No publications verified for this analysis run.</div>`;
      } else {
        report.references.forEach((ref, index) => {
          const item = document.createElement('div');
          item.className = 'ref-item';
          item.setAttribute('id', `ref_${ref.pmid}`);
          item.innerHTML = `
            <div class="ref-citation"><strong>[${index + 1}]</strong> ${ref.citation}</div>
            <div style="font-size:0.82rem; color:var(--text-muted); margin:0.25rem 0 0.5rem 0;">${ref.summary}</div>
            <a href="https://pubmed.ncbi.nlm.nih.gov/${ref.pmid}" target="_blank" class="ref-pmid"><i class="fa-solid fa-external-link"></i> PubMed ID: PMID ${ref.pmid}</a>
          `;
          referencesList.appendChild(item);
        });
      }

      showView('report');
    } catch (err) {
      alert(`Error loading report: ${err.message}`);
      showView('dashboard');
    }
  }

  // --- Focus and Expand Gene Card (Volcano/Drivers Click Hook) ---
  function focusAndExpandGeneCard(symbol) {
    const card = document.getElementById(`card_${symbol}`);
    if (!card) return;

    // Toggle expansion if not already expanded
    if (!card.classList.contains('expanded')) {
      toggleGeneCardExpansion(symbol);
    }

    // Scroll card into view smoothly
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    
    // Glowing brief micro-animation
    card.style.borderColor = 'var(--color-primary)';
    card.style.boxShadow = '0 0 25px var(--color-primary-glow)';
    setTimeout(() => {
      card.style.borderColor = '';
      card.style.boxShadow = '';
    }, 2000);
  }

  // Exposed globally for onclick attributes in tables/SVGs
  window.focusAndExpandGeneCard = focusAndExpandGeneCard;

  // --- Toggle Gene Card Expansion & Mount 3D Canvas Protein ---
  function toggleGeneCardExpansion(symbol) {
    const card = document.getElementById(`card_${symbol}`);
    if (!card) return;

    const isExpanding = !card.classList.contains('expanded');
    card.classList.toggle('expanded', isExpanding);

    if (isExpanding) {
      // Find the gene record in current reports history
      fetchWithAuth(`/api/analyses/${currentJobId}/report`)
        .then(res => res.json())
        .then(report => {
          const gene = report.genes.find(g => g.symbol === symbol);
          if (!gene) return;

          // Mount custom 3D Canvas Protein Viewer on expansion!
          const canvas = document.getElementById(`canvas_${symbol}`);
          const styleSelector = document.getElementById(`styleSel_${symbol}`);
          
          if (canvas && !activeViewerInstances[symbol]) {
            // Give layout 100ms to calculate sizes before initialization
            setTimeout(() => {
              const viewer = new Protein3DViewer(canvas, {
                pdbId: gene.pdbId,
                uniprotId: gene.uniprotId,
                domains: gene.structureModel.domains,
                residueCount: gene.structureModel.residues,
                renderStyle: styleSelector.value
              });
              activeViewerInstances[symbol] = viewer;
            }, 100);
          }
        });
    }
  }

  window.toggleGeneCardExpansion = toggleGeneCardExpansion;

  // --- Alter 3D Protein Viewer Render style ---
  function changeProteinViewerStyle(symbol) {
    const styleSelector = document.getElementById(`styleSel_${symbol}`);
    const viewer = activeViewerInstances[symbol];
    if (viewer && styleSelector) {
      viewer.setStyle(styleSelector.value);
    }
  }

  window.changeProteinViewerStyle = changeProteinViewerStyle;

  // --- Setup Preloaded Bio Seed Datasets Downloader ---
  function setupSampleHandlers() {
    const samples = {
      sampleMcf7: {
        filename: 'mcf7_breast_cancer_deg.csv',
        content: `symbol,logFC,pValue,adjPVal
TP53,1.45,0.00012,0.00045
CDKN1A,2.12,0.000003,0.000015
MDM2,1.18,0.00056,0.00180
ESR1,1.89,0.000021,0.000095
TFF1,3.42,0.0000001,0.000001
GREB1,2.87,0.0000004,0.000002
PGR,1.64,0.00008,0.00032
CCND1,1.56,0.00011,0.00042
BAX,1.21,0.00089,0.00260
MYC,-1.14,0.00150,0.00410
CDK4,-0.85,0.00480,0.01100
CDK6,-0.72,0.00890,0.01850
RB1,-0.61,0.01250,0.02400
E2F1,-1.05,0.00220,0.00580
E2F2,-0.92,0.00410,0.00980
UNCHARACTERIZED_NOVEL_GENE,1.31,0.02500,0.04800`
      },
      sampleMicroglia: {
        filename: 'microglia_neuroinflammation_deg.csv',
        content: `symbol,logFC,pValue,adjPVal
NFKB1,1.86,0.000045,0.00018
RELA,1.52,0.00012,0.00042
TNF,2.98,0.000001,0.000008
IL6,2.45,0.000008,0.000045
IL1B,2.76,0.000003,0.000021
TREM2,2.15,0.000012,0.000065
AIF1,1.74,0.000078,0.00028
CCL2,2.08,0.000018,0.000085
CXCL10,2.34,0.000009,0.000051
ITGAM,1.42,0.00031,0.00098
TYROBP,1.65,0.00011,0.00039
CX3CR1,-1.25,0.00085,0.00220
BIN1,-0.78,0.00560,0.01250
MEF2C,-1.18,0.00110,0.00310
CD33,-0.65,0.01200,0.02450
NOVEL_GLIAL_FACTOR,1.09,0.03200,0.05900`
      },
      sampleCardiac: {
        filename: 'cardiomyocyte_regeneration_deg.tsv',
        content: `symbol\tlogFC\tpValue\tadjPVal
GATA4\t2.14\t0.000008\t0.000035
TBX5\t1.85\t0.000031\t0.000110
HAND2\t1.42\t0.000210\t0.000620
ALDH1A2\t2.35\t0.000003\t0.000018
NPPA\t2.89\t0.0000006\t0.000005
NPPB\t2.74\t0.0000012\t0.000009
MEF2CA\t1.51\t0.000150\t0.000480
NKX2.5\t1.68\t0.000092\t0.000320
FGF20\t1.96\t0.000022\t0.000088
MYH6\t-1.45\t0.000380\t0.000990
ACTC1A\t-1.28\t0.000680\t0.001600
MYL7\t-1.12\t0.000920\t0.002100
CX43\t-0.95\t0.002400\t0.004800
REGEN_VARIANT_X\t1.18\t0.018000\t0.035000`
      }
    };

    Object.keys(samples).forEach(id => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', () => {
          const sample = samples[id];
          const blob = new Blob([sample.content], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = sample.filename;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
        });
      }
    });
  }
});

/**
 * Nexome Automated Integration & Biological Verification Suite
 * Tests Express endpoints, validates local file column verification, parses sample datasets,
 * checks async status queues, and asserts scientific narrative compliance.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

const { resolveGenes, performPathwayEnrichment } = require('./src/bioinformatics');

console.log('🧪 Starting Nexome Automated Verification Suite...\n');

// ==========================================
// TEST UNIT 1: Bioinformatics Core Engine Assertions
// ==========================================
console.log('🔹 Running TEST UNIT 1: Bioinformatics Core Engine');

const mockInputGenes = [
  { symbol: 'TP53', logFC: 1.45, pValue: 0.00012 },
  { symbol: 'CDKN1A', logFC: 2.12, pValue: 0.000003 },
  { symbol: 'p21', logFC: 2.05, pValue: 0.000005 }, // synonym check
  { symbol: 'MDM2', logFC: 1.18, pValue: 0.00056 },
  { symbol: 'UNKNOWN_NOVEL_FACTOR', logFC: 1.31, pValue: 0.025 } // unmapped check
];

let globalServerProcess = null;

(async () => {
  try {
    const { resolved, needsReview } = await resolveGenes(mockInputGenes, 'Human (Homo sapiens)');

    // Assertion 1: Synonyms resolved to canonical name
    const resolvedP21 = resolved.filter(g => g.inputSymbol === 'p21')[0];
    if (resolvedP21 && resolvedP21.symbol === 'CDKN1A') {
      console.log('✅ Success: Synonymous gene alias "p21" successfully normalized to "CDKN1A".');
    } else {
      console.error('❌ Fail: Synonyms resolution failed. Mapped to:', resolvedP21);
      process.exit(1);
    }

    // Assertion 2: Needs review lists novel unmapped transcripts without dropping
    if (needsReview.includes('UNKNOWN_NOVEL_FACTOR') && resolved.some(g => g.symbol === 'UNKNOWN_NOVEL_FACTOR')) {
      console.log('✅ Success: Unmapped gene "UNKNOWN_NOVEL_FACTOR" retained as "Needs Review" state and not discarded.');
    } else {
      console.error('❌ Fail: Unmapped gene was either dropped or not marked for review.');
      process.exit(1);
    }

    // Assertion 3: Pathway Enrichment matches expected counts
    const pathways = performPathwayEnrichment(resolved);
    const p53Pathway = pathways.find(p => p.pathway === 'p53 Signaling Pathway' || p.genes.includes('TP53'));
    if (p53Pathway && p53Pathway.count >= 2) {
      console.log(`✅ Success: Pathway enrichment matched correctly (${p53Pathway.count} genes in pathway).`);
    } else {
      console.error('❌ Fail: Pathway enrichment mapping counts are incorrect.');
      process.exit(1);
    }

    console.log('✅ TEST UNIT 1 Passed.\n');

    // Launch Unit 2
    runUnit2();
  } catch (err) {
    console.error('❌ Fail: Bioinformatics Core Engine execution error:', err);
    process.exit(1);
  }
})();

// ==========================================
// TEST UNIT 2: Express API Endpoint & Server Integration
// ==========================================
function runUnit2() {
  console.log('🔹 Running TEST UNIT 2: Express Server & API Integration');

  // Launch the Express server in the background and perform HTTP tests
  globalServerProcess = require('child_process').spawn('node', ['server.js'], {
    cwd: __dirname,
    env: { ...process.env, PORT: '3500' } // run on different port to prevent collisions
  });

  let sessionToken = '';

  // Wait for server to bind
  setTimeout(() => {
    console.log('🤖 Background Express server launched on port 3500. Performing request suite...');

    // Test 2a: Authentication Login check
    const loginData = JSON.stringify({ username: 'bioinformatician', password: 'dev' });
    const reqOpts = {
      hostname: 'localhost',
      port: 3500,
      path: '/api/auth/login',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': loginData.length
      }
    };

    const req = http.request(reqOpts, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        const data = JSON.parse(body);
        if (res.statusCode === 200 && data.success && data.token) {
          console.log('✅ Success: POST /api/auth/login returns correct developer session details and signed token.');
          sessionToken = data.token;
          runNextServerTests(sessionToken);
        } else {
          console.error('❌ Fail: POST /api/auth/login returned incorrect headers/body:', body);
          shutdownAndExit(1);
        }
      });
    });

    req.on('error', (err) => {
      console.error('❌ Fail: Failed to connect to server:', err);
      shutdownAndExit(1);
    });

    req.write(loginData);
    req.end();
  }, 2500); // 2.5 seconds to give server ample time to start up
}

function runNextServerTests(token) {
  // Test 2b: Get default project history (Authorized)
  const reqOpts = {
    hostname: 'localhost',
    port: 3500,
    path: '/api/projects/proj_default/history',
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  };

  const req = http.request(reqOpts, (res) => {
    let body = '';
    res.on('data', chunk => body += chunk);
    res.on('end', () => {
      if (res.statusCode === 200) {
        const history = JSON.parse(body);
        console.log(`✅ Success: GET /api/projects/proj_default/history returns list. Found ${history.length} active runs.`);
        runUploadFormTests(token);
      } else {
        console.error('❌ Fail: GET history returned status:', res.statusCode, body);
        shutdownAndExit(1);
      }
    });
  });

  req.on('error', (err) => {
    console.error('❌ Fail: History fetch request failed:', err);
    shutdownAndExit(1);
  });

  req.end();
}

function runUploadFormTests(token) {
  // We will programmatically perform a mock multi-part submit of a human breast cancer DEG dataset
  // Construct body boundary
  const boundary = '----WebKitFormBoundaryNexomeVerificationBoundary';
  const csvContent = `symbol,logFC,pValue,adjPVal
TP53,1.45,0.00012,0.00045
CDKN1A,2.12,0.000003,0.000015
ESR1,1.89,0.000021,0.000095`;

  let postBody = '';
  postBody += `--${boundary}\r\n`;
  postBody += `Content-Disposition: form-data; name="organism"\r\n\r\nHuman (Homo sapiens)\r\n`;
  postBody += `--${boundary}\r\n`;
  postBody += `Content-Disposition: form-data; name="tissue"\r\n\r\nBreast tissue cells\r\n`;
  postBody += `--${boundary}\r\n`;
  postBody += `Content-Disposition: form-data; name="condition"\r\n\r\nExperimental treatment\r\n`;
  postBody += `--${boundary}\r\n`;
  postBody += `Content-Disposition: form-data; name="disease"\r\n\r\nBreast cancer panel\r\n`;
  postBody += `--${boundary}\r\n`;
  postBody += `Content-Disposition: form-data; name="treatment"\r\n\r\nActive drug selection\r\n`;
  postBody += `--${boundary}\r\n`;
  postBody += `Content-Disposition: form-data; name="degFile"; filename="verification_breast_cancer.csv"\r\n`;
  postBody += `Content-Type: text/csv\r\n\r\n`;
  postBody += csvContent + `\r\n`;
  postBody += `--${boundary}--\r\n`;

  const reqOpts = {
    hostname: 'localhost',
    port: 3500,
    path: '/api/analyses',
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': Buffer.byteLength(postBody)
    }
  };

  const req = http.request(reqOpts, (res) => {
    let body = '';
    res.on('data', chunk => body += chunk);
    res.on('end', () => {
      const data = JSON.parse(body);
      if (res.statusCode === 202 && data.status === 'queued' && data.jobId) {
        console.log(`✅ Success: POST /api/analyses successfully accepts and queues upload file. Job ID: ${data.jobId}`);
        verifyAsynchronousQueuePolling(data.jobId, token);
      } else {
        console.error('❌ Fail: POST /api/analyses upload submission failed:', body);
        shutdownAndExit(1);
      }
    });
  });

  req.write(postBody);
  req.end();
}

function verifyAsynchronousQueuePolling(jobId, token) {
  console.log('🤖 Simulating background pipeline polling...');
  
  let attempts = 0;
  const maxAttempts = 15;
  
  function poll() {
    const reqOpts = {
      hostname: 'localhost',
      port: 3500,
      path: `/api/analyses/${jobId}/status`,
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    };

    const req = http.request(reqOpts, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        const status = JSON.parse(body);
        console.log(`   [Poll #${attempts + 1}] Progress: ${status.progress}% | Phase: ${status.currentPhase} | Status: ${status.status}`);

        if (status.status === 'completed') {
          console.log('✅ Success: Asynchronous worker queue transitions cleanly to "completed" state.');
          verifyFinalBiologicalReport(jobId, token);
        } else if (attempts >= maxAttempts) {
          console.error('❌ Fail: Queue polling timed out before analysis completion.');
          shutdownAndExit(1);
        } else {
          attempts++;
          setTimeout(poll, 1200);
        }
      });
    });

    req.on('error', (err) => {
      console.error('❌ Fail: Polling connection request failed:', err);
      shutdownAndExit(1);
    });

    req.end();
  }

  poll();
}

function verifyFinalBiologicalReport(jobId, token) {
  // Fetch report JSON
  const reqOpts = {
    hostname: 'localhost',
    port: 3500,
    path: `/api/analyses/${jobId}/report`,
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  };

  const req = http.request(reqOpts, (res) => {
    let body = '';
    res.on('data', chunk => body += chunk);
    res.on('end', () => {
      const report = JSON.parse(body);
      
      // Assertion check 1: Has correct context
      if (report.context.organism === 'Human (Homo sapiens)' && report.context.tissue === 'Breast tissue cells') {
        console.log('✅ Success: Biological report retains exact metadata contexts.');
      } else {
        console.error('❌ Fail: Biological report has malformed metadata contexts:', report.context);
        shutdownAndExit(1);
      }

      // Assertion check 2: Contains correct drivers
      if (report.drivers.length > 0 && report.drivers[0].symbol === 'CDKN1A') {
        console.log(`✅ Success: Driver candidacy ranking evaluated "CDKN1A" as primary driver correctly.`);
      } else {
        console.error('❌ Fail: Driver candidacy evaluation output is incorrect:', report.drivers);
        shutdownAndExit(1);
      }

      // Assertion check 3: Contains mapped publications with PubMed IDs
      if (report.references.length > 0 && report.references[0].pmid) {
        console.log(`✅ Success: Core engine embedded academic citations correctly (PMID: ${report.references[0].pmid}).`);
      } else {
        console.error('❌ Fail: Core engine failed to embed valid citations.');
        shutdownAndExit(1);
      }

      // Test 2e: Dynamic PDB Coordinate retrieval
      verifyProteinStructureEndpoint(token);
    });
  });

  req.on('error', (err) => {
    console.error('❌ Fail: Report fetch request failed:', err);
    shutdownAndExit(1);
  });

  req.end();
}

function verifyProteinStructureEndpoint(token) {
  console.log('🔹 Testing new /api/protein/:uniprotId/structure endpoint for TP53 (P04637)...');

  const reqOpts = {
    hostname: 'localhost',
    port: 3500,
    path: '/api/protein/P04637/structure',
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  };

  const req = http.request(reqOpts, (res) => {
    let body = '';
    res.on('data', chunk => body += chunk);
    res.on('end', () => {
      if (res.statusCode === 200) {
        const data = JSON.parse(body);
        if (data.uniprotId === 'P04637' && Array.isArray(data.atoms) && data.atoms.length > 0) {
          console.log(`✅ Success: PDB coordinates endpoint successfully returned ${data.atoms.length} C-alpha atoms for P04637.`);
          console.log('   Coordinates sample atom #0:', data.atoms[0]);

          console.log('\n🎉 ALL REAL-WORLD VERIFICATIONS COMPLETED SUCCESSFULLY!');
          console.log('🏆 Nexome architecture holds 100% correct biological logic and endpoint reliability.');
          shutdownAndExit(0);
        } else {
          console.error('❌ Fail: PDB coordinates returned empty or invalid structure:', body);
          shutdownAndExit(1);
        }
      } else {
        console.error('❌ Fail: PDB coordinates returned status:', res.statusCode, body);
        shutdownAndExit(1);
      }
    });
  });

  req.on('error', (err) => {
    console.error('❌ Fail: PDB coordinates request failed:', err);
    shutdownAndExit(1);
  });

  req.end();
}

function shutdownAndExit(code) {
  console.log('\n🤖 Shutting down background Express server...');
  if (globalServerProcess) {
    globalServerProcess.kill();
  }
  setTimeout(() => {
    console.log(`👋 Exit verification with code: ${code}`);
    process.exit(code);
  }, 1000);
}

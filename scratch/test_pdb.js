const http = require('https');

async function testPdb() {
  try {
    const uniprotId = 'P04637'; // TP53
    console.log(`Querying AlphaFold DB API for ${uniprotId}...`);
    const apiRes = await fetch(`https://alphafold.ebi.ac.uk/api/prediction/${uniprotId}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });
    if (!apiRes.ok) {
      const errText = await apiRes.text().catch(() => '');
      throw new Error(`Failed to query AlphaFold API for ${uniprotId}. Status: ${apiRes.status} ${apiRes.statusText}. Response: ${errText}`);
    }
    const predictions = await apiRes.json();
    if (!predictions || predictions.length === 0) {
      throw new Error(`No prediction found for ${uniprotId}`);
    }
    
    // Get the first prediction
    const prediction = predictions[0];
    const pdbUrl = prediction.pdbUrl;
    console.log(`Found PDB URL: ${pdbUrl}`);
    
    console.log('Fetching PDB file...');
    const pdbRes = await fetch(pdbUrl);
    if (!pdbRes.ok) {
      throw new Error(`Failed to fetch PDB file from ${pdbUrl}`);
    }
    const pdbText = await pdbRes.text();
    
    console.log('Parsing C-alpha atoms...');
    const lines = pdbText.split('\n');
    const caAtoms = [];
    
    for (const line of lines) {
      if (line.startsWith('ATOM  ') || line.startsWith('HETATM')) {
        const atomName = line.substring(12, 16).trim();
        if (atomName === 'CA') {
          const resName = line.substring(17, 20).trim();
          const chainId = line.substring(21, 22).trim();
          const resSeq = parseInt(line.substring(22, 26).trim(), 10);
          const x = parseFloat(line.substring(30, 38).trim());
          const y = parseFloat(line.substring(38, 46).trim());
          const z = parseFloat(line.substring(46, 54).trim());
          
          caAtoms.push({
            index: caAtoms.length,
            resSeq,
            resName,
            chainId,
            x,
            y,
            z
          });
        }
      }
    }
    
    console.log(`Parsed ${caAtoms.length} C-alpha atoms successfully.`);
    console.log('First 5 C-alpha atoms:', caAtoms.slice(0, 5));
  } catch (err) {
    console.error('Error:', err);
  }
}

testPdb();

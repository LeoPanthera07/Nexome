/**
 * Nexome Protein Structure Resolver & PDB C-Alpha Backbone Parser
 * Dynamically queries AlphaFold DB, retrieves PDB files, parses C-Alpha atoms,
 * and maintains an in-memory structure cache.
 */

const STRUCTURE_CACHE = new Map();

/**
 * Fetches the AlphaFold prediction and parses its PDB file for C-alpha atoms.
 * @param {string} uniprotId - Reviewed UniProt accession ID (e.g. 'P04637')
 * @returns {Promise<{atoms: Array<{index: number, resSeq: number, resName: string, x: number, y: number, z: number}>} | null>}
 */
async function fetchProteinStructure(uniprotId) {
  if (!uniprotId || uniprotId === 'P00000' || uniprotId === 'Q99MOCK') {
    return null;
  }

  const cleanId = String(uniprotId).trim().toUpperCase();
  if (STRUCTURE_CACHE.has(cleanId)) {
    return STRUCTURE_CACHE.get(cleanId);
  }

  try {
    console.log(`[AlphaFold Engine] Resolving 3D structure for UniProt ID: ${cleanId}`);

    // Query AlphaFold EBI API
    const response = await fetch(`https://alphafold.ebi.ac.uk/api/prediction/${cleanId}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });

    if (!response.ok) {
      console.warn(`[AlphaFold Engine] AlphaFold prediction lookup failed for ${cleanId}. Status: ${response.status}`);
      return null;
    }

    const predictions = await response.json();
    if (!predictions || predictions.length === 0) {
      console.warn(`[AlphaFold Engine] No prediction models returned for ${cleanId}`);
      return null;
    }

    // Retrieve standard PDB file URL
    const prediction = predictions[0];
    const pdbUrl = prediction.pdbUrl;
    if (!pdbUrl) {
      console.warn(`[AlphaFold Engine] No PDB download URL found for prediction: ${prediction.entryId}`);
      return null;
    }

    console.log(`[AlphaFold Engine] Downloading structure file: ${pdbUrl}`);
    const pdbRes = await fetch(pdbUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });

    if (!pdbRes.ok) {
      console.warn(`[AlphaFold Engine] Failed to download PDB from ${pdbUrl}. Status: ${pdbRes.status}`);
      return null;
    }

    const pdbText = await pdbRes.text();
    const lines = pdbText.split('\n');
    const atoms = [];

    for (const line of lines) {
      // Parse ATOM/HETATM records
      if (line.startsWith('ATOM  ') || line.startsWith('HETATM')) {
        const atomName = line.substring(12, 16).trim();
        
        // Filter strictly for C-alpha (CA) atoms which map the backbone!
        if (atomName === 'CA') {
          const resName = line.substring(17, 20).trim();
          const chainId = line.substring(21, 22).trim();
          const resSeq = parseInt(line.substring(22, 26).trim(), 10);
          
          // Coordinate positions
          const x = parseFloat(line.substring(30, 38).trim());
          const y = parseFloat(line.substring(38, 46).trim());
          const z = parseFloat(line.substring(46, 54).trim());

          if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
            atoms.push({
              index: atoms.length,
              resSeq,
              resName,
              x,
              y,
              z
            });
          }
        }
      }
    }

    if (atoms.length === 0) {
      console.warn(`[AlphaFold Engine] Zero C-alpha backbone atoms parsed from PDB file for ${cleanId}`);
      return null;
    }

    console.log(`[AlphaFold Engine] Parsed ${atoms.length} C-alpha atoms successfully for ${cleanId}`);
    const result = { uniprotId: cleanId, atoms };
    STRUCTURE_CACHE.set(cleanId, result);
    return result;

  } catch (err) {
    console.error(`[AlphaFold Engine] Critical error resolving structure for ${cleanId}:`, err);
    return null;
  }
}

module.exports = {
  fetchProteinStructure
};

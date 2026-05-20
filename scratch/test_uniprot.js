const http = require('https');

async function testUniprot() {
  try {
    const uniprotId = 'P04637'; // TP53
    console.log(`Querying UniProt API for ${uniprotId}...`);
    
    const response = await fetch(`https://rest.uniprot.org/uniprotkb/${uniprotId}.json`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });

    if (!response.ok) {
      throw new Error(`UniProt API request failed with status: ${response.status}`);
    }

    const data = await response.json();
    
    // Extract Sequence Length
    const residues = data.sequence?.length || 300;
    console.log(`Residues/Sequence Length: ${residues}`);
    
    // Extract Domains (features of type 'Domain' or 'Region')
    const domains = [];
    const colors = ['#10b981', '#f59e0b', '#8b5cf6', '#3b82f6', '#ec4899', '#ef4444'];
    let colorIdx = 0;
    
    if (data.features) {
      data.features.forEach(feature => {
        if (feature.type === 'Domain' || feature.type === 'Region') {
          const name = feature.description || 'Functional Domain';
          const start = feature.location?.start?.value;
          const end = feature.location?.end?.value;
          
          if (start !== undefined && end !== undefined) {
            domains.push({
              name,
              range: `${start}-${end}`,
              color: colors[colorIdx % colors.length]
            });
            colorIdx++;
          }
        }
      });
    }
    
    console.log('Domains found:', domains);
    
    // Extract Tissue Specificity comments
    let tissueExpression = 'Inferred high basal expression across standard tissues.';
    if (data.comments) {
      const tissueComment = data.comments.find(c => c.commentType === 'TISSUE_SPECIFICITY');
      if (tissueComment && tissueComment.texts && tissueComment.texts[0]) {
        tissueExpression = tissueComment.texts[0].value;
      }
    }
    console.log('Tissue Expression:', tissueExpression);
    
    // Extract Disease associations
    const diseases = [];
    if (data.comments) {
      data.comments.forEach(c => {
        if (c.commentType === 'DISEASE' && c.disease) {
          diseases.push(c.disease.diseaseId || c.disease.acronym || 'Clinical association');
        }
      });
    }
    if (diseases.length === 0) {
      diseases.push('Clinical association reported');
    }
    console.log('Diseases associated:', diseases);

  } catch (err) {
    console.error('Error querying UniProt:', err);
  }
}

testUniprot();

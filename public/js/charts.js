/**
 * Nexome Interactive SVG Biological Visualizations
 * Procedurally draws crisp, responsive Volcano Plots and Pathway Enrichment Charts
 * with mouse-hover tooltips, significance thresh-lines, and interactive card-focus actions.
 */

class BiologicalCharts {
  /**
   * Generates a premium interactive Volcano Plot inside the container.
   * Plots -log10(p-value) vs log2(Fold Change)
   */
  static renderVolcanoPlot(containerId, genes, onGeneSelect) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = ''; // clear

    // Set SVG margins and bounds
    const width = container.clientWidth || 500;
    const height = 350;
    const padding = { top: 30, right: 30, bottom: 50, left: 50 };

    // Calculate -log10(p-value) for each gene
    const data = genes.map(g => {
      const logFC = parseFloat(g.logFC);
      const pVal = parseFloat(g.pValue) || 0.000001;
      const negLogP = -Math.log10(pVal);
      return {
        symbol: g.symbol,
        logFC,
        pValue: pVal,
        negLogP,
        status: g.status,
        color: g.status === 'Needs Review' ? 'hsl(38, 92%, 50%)' :
               (logFC >= 1.0 && pVal <= 0.05) ? 'hsl(150, 84%, 43%)' :
               (logFC <= -1.0 && pVal <= 0.05) ? 'hsl(354, 76%, 59%)' : 'hsl(220, 14%, 66%)'
      };
    });

    // Find axis bounds
    let maxAbsFC = Math.max(...data.map(d => Math.abs(d.logFC)), 2.0);
    // Add extra padding to bounds
    const minX = -maxAbsFC - 0.5;
    const maxX = maxAbsFC + 0.5;
    const minY = 0;
    const maxY = Math.max(...data.map(d => d.negLogP), 3.0) + 0.5;

    // Helper functions to translate data coordinates to screen coordinates
    const scaleX = (val) => padding.left + ((val - minX) / (maxX - minX)) * (width - padding.left - padding.right);
    const scaleY = (val) => height - padding.bottom - ((val - minY) / (maxY - minY)) * (height - padding.top - padding.bottom);

    // Create Tooltip DOM element if not exists
    let tooltip = document.querySelector('.svg-tooltip');
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.className = 'svg-tooltip';
      document.body.appendChild(tooltip);
    }

    // Build SVG element
    let svgHtml = `<svg class="volcano-svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%">`;

    // 1. Draw Grid Lines
    for (let x = Math.ceil(minX); x <= maxX; x++) {
      const sx = scaleX(x);
      svgHtml += `<line x1="${sx}" y1="${padding.top}" x2="${sx}" y2="${height - padding.bottom}" stroke="rgba(30,41,59,0.3)" stroke-width="1" />`;
      svgHtml += `<text x="${sx}" y="${height - padding.bottom + 18}" fill="hsl(220, 14%, 66%)" font-size="9" text-anchor="middle" font-family="monospace">${x}</text>`;
    }

    const yStep = Math.ceil(maxY / 5);
    for (let y = 0; y <= maxY; y += yStep) {
      const sy = scaleY(y);
      svgHtml += `<line x1="${padding.left}" y1="${sy}" x2="${width - padding.right}" y2="${sy}" stroke="rgba(30,41,59,0.3)" stroke-width="1" />`;
      svgHtml += `<text x="${padding.left - 10}" y="${sy + 4}" fill="hsl(220, 14%, 66%)" font-size="9" text-anchor="end" font-family="monospace">${y}</text>`;
    }

    // 2. Draw Significance Cut-off Lines (p-value = 0.05 -> negLogP = 1.3, logFC = +/- 1.0)
    const sigY = scaleY(-Math.log10(0.05));
    const fcLeftX = scaleX(-1.0);
    const fcRightX = scaleX(1.0);

    svgHtml += `<line x1="${padding.left}" y1="${sigY}" x2="${width - padding.right}" y2="${sigY}" stroke="rgba(239, 68, 68, 0.4)" stroke-width="1" stroke-dasharray="4,4" />`;
    svgHtml += `<line x1="${fcLeftX}" y1="${padding.top}" x2="${fcLeftX}" y2="${height - padding.bottom}" stroke="rgba(59, 130, 246, 0.4)" stroke-width="1" stroke-dasharray="4,4" />`;
    svgHtml += `<line x1="${fcRightX}" y1="${padding.top}" x2="${fcRightX}" y2="${height - padding.bottom}" stroke="rgba(59, 130, 246, 0.4)" stroke-width="1" stroke-dasharray="4,4" />`;

    // 3. Draw Axis Lines
    svgHtml += `<line x1="${padding.left}" y1="${height - padding.bottom}" x2="${width - padding.right}" y2="${height - padding.bottom}" stroke="hsl(223, 20%, 30%)" stroke-width="1.5" />`;
    svgHtml += `<line x1="${padding.left}" y1="${padding.top}" x2="${padding.left}" y2="${height - padding.bottom}" stroke="hsl(223, 20%, 30%)" stroke-width="1.5" />`;

    // 4. Axis Labels
    svgHtml += `<text x="${(width - padding.left - padding.right)/2 + padding.left}" y="${height - 12}" fill="hsl(220, 20%, 94%)" font-size="10" font-weight="600" text-anchor="middle" font-family="'Inter', sans-serif">log₂ Fold Change</text>`;
    svgHtml += `<text x="14" y="${(height - padding.top - padding.bottom)/2 + padding.top}" fill="hsl(220, 20%, 94%)" font-size="10" font-weight="600" text-anchor="middle" font-family="'Inter', sans-serif" transform="rotate(-90 14 ${(height - padding.top - padding.bottom)/2 + padding.top})">-log₁₀(p-value)</text>`;

    // 5. Draw Gene Points
    data.forEach(d => {
      const cx = scaleX(d.logFC);
      const cy = scaleY(d.negLogP);
      const r = d.status === 'Needs Review' ? 6 : 5;

      svgHtml += `<circle class="volcano-point" cx="${cx}" cy="${cy}" r="${r}" fill="${d.color}" stroke="rgba(10, 15, 29, 0.5)" stroke-width="1" 
        data-symbol="${d.symbol}" data-logfc="${d.logFC.toFixed(3)}" data-pval="${d.pValue.toExponential(3)}" data-neglogp="${d.negLogP.toFixed(2)}" />`;
    });

    svgHtml += `</svg>`;
    container.innerHTML = svgHtml;

    // Attach Interactive Tooltip and Click events to points
    const points = container.querySelectorAll('.volcano-point');
    points.forEach(p => {
      p.addEventListener('mouseenter', (e) => {
        const symbol = p.getAttribute('data-symbol');
        const logfc = p.getAttribute('data-logfc');
        const pval = p.getAttribute('data-pval');
        
        tooltip.innerHTML = `<strong>${symbol}</strong><br>log₂FC: ${logfc}<br>p-val: ${pval}`;
        tooltip.style.display = 'block';
      });

      p.addEventListener('mousemove', (e) => {
        tooltip.style.left = (e.pageX + 15) + 'px';
        tooltip.style.top = (e.pageY - 15) + 'px';
      });

      p.addEventListener('mouseleave', () => {
        tooltip.style.display = 'none';
      });

      p.addEventListener('click', () => {
        const symbol = p.getAttribute('data-symbol');
        if (onGeneSelect) onGeneSelect(symbol);
      });
    });
  }

  /**
   * Generates a Pathway Enrichment Bubble Chart using SVG.
   * Bars represent enrichment score, bubbles represent gene overlap count.
   */
  static renderPathwayChart(containerId, pathways) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = ''; // clear

    if (!pathways || pathways.length === 0) {
      container.innerHTML = `<div style="color:hsl(220,14%,66%); text-align:center; padding-top:4rem;">No pathways enriched in dataset.</div>`;
      return;
    }

    const width = container.clientWidth || 400;
    const height = 350;
    const padding = { top: 20, right: 30, bottom: 40, left: 140 };

    // Select top 6 pathways to prevent chart overflow and sanitize any infinite scores
    const chartData = pathways.slice(0, 6).map(d => {
      const parsedScore = parseFloat(d.score);
      return {
        ...d,
        score: isFinite(parsedScore) ? parsedScore : 150.0
      };
    });

    const maxCount = Math.max(...chartData.map(d => d.count), 2);
    const maxScore = Math.max(...chartData.map(d => d.score), 2.0);

    const scaleX = (score) => padding.left + (score / maxScore) * (width - padding.left - padding.right - 40);
    const rowHeight = (height - padding.top - padding.bottom) / chartData.length;

    let tooltip = document.querySelector('.svg-tooltip');
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.className = 'svg-tooltip';
      document.body.appendChild(tooltip);
    }

    let svgHtml = `<svg class="pathway-svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%">`;

    // 1. Draw Grid Lines
    const gridStep = maxScore / 4;
    for (let s = 0; s <= maxScore; s += gridStep) {
      const sx = scaleX(s);
      svgHtml += `<line x1="${sx}" y1="${padding.top}" x2="${sx}" y2="${height - padding.bottom}" stroke="rgba(30,41,59,0.3)" stroke-width="1" />`;
      svgHtml += `<text x="${sx}" y="${height - padding.bottom + 18}" fill="hsl(220, 14%, 66%)" font-size="9" text-anchor="middle" font-family="monospace">${s.toFixed(1)}</text>`;
    }

    // 2. Draw Pathways
    chartData.forEach((d, idx) => {
      const y = padding.top + idx * rowHeight + rowHeight/2;
      const barEnd = scaleX(parseFloat(d.score));
      
      // Calculate Bubble size proportional to Overlapping gene count
      const bubbleRadius = Math.max(8, 6 + (d.count / maxCount) * 14);

      // Color intensity proportional to pathway p-value
      const pVal = d.pValue;
      const intensity = Math.min(90, 45 + Math.floor(-Math.log10(pVal) * 5));
      const bubbleColor = `hsl(187, 92%, ${intensity}%)`;

      // Draw background bar track
      svgHtml += `<rect x="${padding.left}" y="${y - 6}" width="${barEnd - padding.left}" height="12" fill="hsla(187, 92%, 45%, 0.1)" rx="3" />`;

      // Draw Pathway Label text (truncate if too long)
      const label = d.pathway.length > 22 ? d.pathway.slice(0, 20) + '...' : d.pathway;
      svgHtml += `<text x="${padding.left - 15}" y="${y + 4}" fill="hsl(220, 20%, 94%)" font-size="10.5" font-weight="500" text-anchor="end" font-family="'Inter', sans-serif">${label}</text>`;

      // Draw enrichment Bubble
      svgHtml += `<circle class="pathway-bubble" cx="${barEnd}" cy="${y}" r="${bubbleRadius}" fill="${bubbleColor}" stroke="rgba(10, 15, 29, 0.8)" stroke-width="1.5"
        data-pathway="${d.pathway}" data-count="${d.count}" data-pval="${d.pValue.toExponential(2)}" data-score="${d.score}" data-genes="${d.genes.join(', ')}" style="cursor:help;" />`;
    });

    // 3. Draw Base line
    svgHtml += `<line x1="${padding.left}" y1="${padding.top}" x2="${padding.left}" y2="${height - padding.bottom}" stroke="hsl(223, 20%, 30%)" stroke-width="1.5" />`;
    svgHtml += `<line x1="${padding.left}" y1="${height - padding.bottom}" x2="${width - padding.right}" y2="${height - padding.bottom}" stroke="hsl(223, 20%, 30%)" stroke-width="1.5" />`;

    // 4. Axis Labels
    svgHtml += `<text x="${(width - padding.left - padding.right)/2 + padding.left}" y="${height - 10}" fill="hsl(220, 20%, 94%)" font-size="10" font-weight="600" text-anchor="middle" font-family="'Inter', sans-serif">Enrichment Score (-log₁₀ p-val * count)</text>`;

    svgHtml += `</svg>`;
    container.innerHTML = svgHtml;

    // Attach hover effects to bubbles
    const bubbles = container.querySelectorAll('.pathway-bubble');
    bubbles.forEach(b => {
      b.addEventListener('mouseenter', (e) => {
        const name = b.getAttribute('data-pathway');
        const count = b.getAttribute('data-count');
        const pval = b.getAttribute('data-pval');
        const score = b.getAttribute('data-score');
        const genesList = b.getAttribute('data-genes');

        tooltip.innerHTML = `<strong>${name}</strong><br>Enriched Score: ${score}<br>p-val: ${pval}<br>Overlap: ${count} genes<br><span style="color:var(--color-primary); font-size:0.7rem;">Genes: ${genesList}</span>`;
        tooltip.style.display = 'block';
      });

      b.addEventListener('mousemove', (e) => {
        tooltip.style.left = (e.pageX + 15) + 'px';
        tooltip.style.top = (e.pageY - 15) + 'px';
      });

      b.addEventListener('mouseleave', () => {
        tooltip.style.display = 'none';
      });
    });
  }
}

// Attach to window namespace
window.BiologicalCharts = BiologicalCharts;

/**
 * Custom High-Performance Interactive 3D Protein Structure Viewer
 * Renders procedural secondary structures (Alpha-helices, Beta-sheets, Loops)
 * directly into HTML5 Canvas with 3D projection, depth sorting, shading,
 * and mouse-drag trackball rotation.
 */

class Protein3DViewer {
  constructor(canvasElement, options = {}) {
    this.canvas = canvasElement;
    this.ctx = this.canvas.getContext('2d');
    this.pdbId = options.pdbId || 'MOCK';
    this.uniprotId = options.uniprotId || '';
    this.domains = options.domains || [{ name: 'Protein Chain', range: '1-300', color: '#10b981' }];
    this.residueCount = options.residueCount || 300;
    this.renderStyle = options.renderStyle || 'ribbon'; // 'ribbon', 'spacefill', 'wireframe'

    // 3D Space Coordinates
    this.atoms = [];
    this.rotationX = 0.5;
    this.rotationY = 0.5;
    this.zoom = 1.0;

    // Mouse Interaction States
    this.isDragging = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    this.setupEventHandlers();
    this.resize();

    // Dynamically load real coordinates from AlphaFold if UniProt ID is reviewed and provided
    if (this.uniprotId && this.uniprotId !== 'P00000' && this.uniprotId !== 'Q99MOCK') {
      this.loadRealStructure();
    } else {
      this.generateProceduralStructure();
      this.render();
    }
  }

  async loadRealStructure() {
    try {
      // Clear canvas and render fetching text
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.font = '11px monospace';
      this.ctx.fillStyle = 'rgba(16, 185, 129, 0.7)';
      this.ctx.fillText(`FETCHING REAL 3D BACKBONE FROM ALPHAFOLD (${this.uniprotId})...`, 15, this.canvas.height / 2);

      const token = localStorage.getItem('nexome_token');
      const response = await fetch(`/api/protein/${this.uniprotId}/structure`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        throw new Error(`Failed to load structure. Status: ${response.status}`);
      }

      const data = await response.json();
      if (data && data.atoms && data.atoms.length > 0) {
        // Map C-alpha backbone atoms to rendering atoms, assigning proper domain colors
        this.atoms = data.atoms.map(atom => {
          let color = '#3b82f6'; // default color
          let domainName = 'Protein Chain';

          for (const d of this.domains) {
            const rangeParts = d.range.split('-');
            const start = parseInt(rangeParts[0], 10);
            const end = parseInt(rangeParts[1], 10);
            if (atom.resSeq >= start && atom.resSeq <= end) {
              color = d.color;
              domainName = d.name;
              break;
            }
          }

          return {
            x: atom.x,
            y: atom.y,
            z: atom.z,
            color,
            domainName,
            index: atom.index
          };
        });

        // Center the coordinates
        let avgX = 0, avgY = 0, avgZ = 0;
        this.atoms.forEach(a => { avgX += a.x; avgY += a.y; avgZ += a.z; });
        avgX /= this.atoms.length;
        avgY /= this.atoms.length;
        avgZ /= this.atoms.length;

        this.atoms.forEach(a => {
          a.x -= avgX;
          a.y -= avgY;
          a.z -= avgZ;
        });

        // Adaptive Zoom Calculation based on protein bounding radius
        const maxRadius = Math.max(...this.atoms.map(a => Math.sqrt(a.x*a.x + a.y*a.y + a.z*a.z)));
        if (maxRadius > 0) {
          this.zoom = 22.0 / maxRadius; // scale adaptively to fit perfectly!
        } else {
          this.zoom = 1.0;
        }

        this.render();
      } else {
        throw new Error('No atom coordinates returned.');
      }
    } catch (err) {
      console.warn(`[3D Protein Viewer] Failed to load AlphaFold backbone for ${this.uniprotId}. Falling back to procedural ribbon.`, err);
      this.generateProceduralStructure();
      this.render();
    }
  }

  resize() {
    const rect = this.canvas.parentNode.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = 250;
    this.center = { x: this.canvas.width / 2, y: this.canvas.height / 2 };
  }

  setStyle(style) {
    this.renderStyle = style;
    this.render();
  }

  /**
   * Generates procedural 3D vectors mimicking actual protein structural folds.
   * Alternates between Alpha-helices (3D spirals), Beta-sheets (zigzag ribbons), and Loops.
   */
  generateProceduralStructure() {
    this.atoms = [];
    let x = 0, y = 0, z = 0;
    let angle = 0;
    
    // Choose seed pattern based on PDB ID string to ensure deterministic unique structures per gene!
    let seed = 0.5;
    if (this.pdbId) {
      let sum = 0;
      for(let i=0; i<this.pdbId.length; i++) sum += this.pdbId.charCodeAt(i);
      seed = (sum % 10) / 10;
    }

    const segmentsCount = 240;
    
    for (let i = 0; i < segmentsCount; i++) {
      // Determine structural fold based on residue index division
      const segmentType = Math.floor((i + seed * 50) / 40) % 3; 

      if (segmentType === 0) {
        // --- Alpha Helix Spiral ---
        angle += 0.4;
        x = Math.sin(angle) * 12 + Math.cos(i * 0.05) * 5;
        y = (i - segmentsCount/2) * 0.45;
        z = Math.cos(angle) * 12 + Math.sin(i * 0.05) * 5;
      } else if (segmentType === 1) {
        // --- Beta Sheet Zigzag flat ribbon ---
        x = Math.sin(i * 0.15) * 4 + (i % 2 === 0 ? 3 : -3);
        y = (i - segmentsCount/2) * 0.5;
        z = Math.cos(i * 0.05) * 10;
      } else {
        // --- Random loop or coil ---
        angle += 0.2;
        x += (Math.sin(angle) * 1.5) - (Math.cos(i * 0.08) * 0.5);
        y = (i - segmentsCount/2) * 0.5;
        z += (Math.cos(angle) * 1.5) - (Math.sin(i * 0.08) * 0.5);
      }

      // Map residue index to biological color domain
      const percent = (i / segmentsCount) * this.residueCount;
      let color = '#3b82f6'; // default
      let domainName = 'Chain';

      for (const d of this.domains) {
        const [start, end] = d.range.split('-').map(Number);
        if (percent >= start && percent <= end) {
          color = d.color;
          domainName = d.name;
          break;
        }
      }

      this.atoms.push({ x, y, z, color, domainName, index: i });
    }

    // Centering the structure coordinates
    let avgX = 0, avgY = 0, avgZ = 0;
    this.atoms.forEach(a => { avgX += a.x; avgY += a.y; avgZ += a.z; });
    avgX /= this.atoms.length;
    avgY /= this.atoms.length;
    avgZ /= this.atoms.length;
    
    this.atoms.forEach(a => {
      a.x -= avgX;
      a.y -= avgY;
      a.z -= avgZ;
    });
  }

  setupEventHandlers() {
    this.canvas.addEventListener('mousedown', (e) => {
      this.isDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isDragging) return;
      
      const deltaX = e.clientX - this.lastMouseX;
      const deltaY = e.clientY - this.lastMouseY;
      
      this.rotationY += deltaX * 0.01;
      this.rotationX += deltaY * 0.01;
      
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      
      this.render();
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });

    // Handle touch controls for responsive mobile/tablet layout
    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        this.isDragging = true;
        this.lastMouseX = e.touches[0].clientX;
        this.lastMouseY = e.touches[0].clientY;
      }
    });

    this.canvas.addEventListener('touchmove', (e) => {
      if (!this.isDragging || e.touches.length !== 1) return;
      const deltaX = e.touches[0].clientX - this.lastMouseX;
      const deltaY = e.touches[0].clientY - this.lastMouseY;
      
      this.rotationY += deltaX * 0.01;
      this.rotationX += deltaY * 0.01;
      
      this.lastMouseX = e.touches[0].clientX;
      this.lastMouseY = e.touches[0].clientY;
      
      this.render();
      e.preventDefault();
    });

    this.canvas.addEventListener('touchend', () => {
      this.isDragging = false;
    });

    // Resize observer
    window.addEventListener('resize', () => {
      this.resize();
      this.render();
    });

    // Automated passive rotation loop to make interface feel "alive" (Dynamic Design)
    const animate = () => {
      if (!this.isDragging) {
        this.rotationY += 0.003;
        this.render();
      }
      requestAnimationFrame(animate);
    };
    
    // Launch passive animation loop after 1 second delay
    setTimeout(animate, 1000);
  }

  /**
   * Projects 3D atoms into 2D screenspace coordinates, incorporating perspective.
   */
  project(atom) {
    // Trigonometric rotation matrices
    const cosX = Math.cos(this.rotationX);
    const sinX = Math.sin(this.rotationX);
    const cosY = Math.cos(this.rotationY);
    const sinY = Math.sin(this.rotationY);

    // Rotate Y
    let x1 = atom.x * cosY - atom.z * sinY;
    let z1 = atom.x * sinY + atom.z * cosY;

    // Rotate X
    let y2 = atom.y * cosX - z1 * sinX;
    let z2 = atom.y * sinX + z1 * cosX;

    // Perspective mapping calculation
    const cameraDistance = 80;
    const perspective = cameraDistance / (cameraDistance + z2);
    
    const scaleFactor = 7.5 * this.zoom * perspective;
    
    return {
      x: this.center.x + x1 * scaleFactor,
      y: this.center.y + y2 * scaleFactor,
      depth: z2, // crucial for sorting and shading
      color: atom.color,
      index: atom.index
    };
  }

  /**
   * Main render method. Handles clear, depth sorting, and rendering types.
   */
  render() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Render Grid background representation in HSL
    this.ctx.strokeStyle = 'rgba(30, 41, 59, 0.5)';
    this.ctx.lineWidth = 1;
    for (let i = 0; i < this.canvas.width; i += 40) {
      this.ctx.beginPath();
      this.ctx.moveTo(i, 0);
      this.ctx.lineTo(i, this.canvas.height);
      this.ctx.stroke();
    }
    for (let j = 0; j < this.canvas.height; j += 40) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, j);
      this.ctx.lineTo(this.canvas.width, j);
      this.ctx.stroke();
    }

    // 1. Project all nodes
    const projected = this.atoms.map(a => this.project(a));

    if (this.renderStyle === 'spacefill') {
      // 2a. Spacefill rendering (Ball-and-stick depth sorted)
      // Sort nodes back-to-front (descending depth)
      projected.sort((a, b) => b.depth - a.depth);

      projected.forEach(atom => {
        // Render Bonds to adjacent atoms
        const next = projected.find(a => a.index === atom.index + 1);
        if (next) {
          this.ctx.beginPath();
          this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
          this.ctx.lineWidth = 3;
          this.ctx.moveTo(atom.x, atom.y);
          this.ctx.lineTo(next.x, next.y);
          this.ctx.stroke();
        }

        // Calculate size based on perspective depth
        const radius = Math.max(3, 8 * (80 / (80 + atom.depth)));

        // Create volumetric illuminated spheres using radial gradients
        const grad = this.ctx.createRadialGradient(
          atom.x - radius/3, atom.y - radius/3, radius/10,
          atom.x, atom.y, radius
        );
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.2, atom.color);
        grad.addColorStop(1, '#05070c');

        this.ctx.beginPath();
        this.ctx.arc(atom.x, atom.y, radius, 0, Math.PI * 2);
        this.ctx.fillStyle = grad;
        this.ctx.fill();
      });

    } else {
      // 2b. Ribbon rendering (Smooth continuous spline)
      // Draw continuous segments with overlapping depth
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';

      for (let i = 0; i < projected.length - 1; i++) {
        const current = projected[i];
        const next = projected[i + 1];

        // Draw connecting segment
        const width = Math.max(1, 10 * (80 / (80 + current.depth)));
        
        // Depth-dependent shading opacity
        const depthOpacity = Math.max(0.2, Math.min(1.0, 1.2 - (current.depth + 40) / 80));

        this.ctx.beginPath();
        this.ctx.moveTo(current.x, current.y);
        this.ctx.lineTo(next.x, next.y);
        
        this.ctx.strokeStyle = current.color;
        this.ctx.lineWidth = width;
        this.ctx.globalAlpha = depthOpacity;
        this.ctx.stroke();

        // If index shows secondary structure transitions, overlay distinct highlights
        if (current.index % 40 === 0) {
          this.ctx.beginPath();
          this.ctx.arc(current.x, current.y, width/1.5, 0, Math.PI * 2);
          this.ctx.fillStyle = '#ffffff';
          this.ctx.globalAlpha = 0.5;
          this.ctx.fill();
        }
      }
      this.ctx.globalAlpha = 1.0; // reset
    }

    // Add high-tech calibration lines around corner
    this.ctx.font = '9px monospace';
    this.ctx.fillStyle = 'rgba(16, 185, 129, 0.4)';
    this.ctx.fillText(`PDB MODEL: ${this.pdbId}`, 15, 20);
    this.ctx.fillText(`ROTATE_X: ${this.rotationX.toFixed(2)} RAD`, 15, 32);
    this.ctx.fillText(`ROTATE_Y: ${this.rotationY.toFixed(2)} RAD`, 15, 44);
  }
}

// Attach to window namespace for access by dashboard
window.Protein3DViewer = Protein3DViewer;

// Inicializar base de datos relacional para el Inventario con Dexie
const db = new Dexie('InventarioHerramientasDB');
db.version(1).stores({
  categories: '++id, nombre',
  tools: '++id, nombre, marca, modelo, serial, cantidad, categoriaId, fechaAdquisicion'
});

let deferredPrompt = null; 
let toolSearchQuery = ''; 
let loadedBackupData = null; 

// ========== UTILERÍAS ==========
function getFormattedCurrentDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ========== MANEJO DE FLUJO Y NAVEGACIÓN ==========
document.querySelectorAll('.menu-item').forEach(item => {
  item.addEventListener('click', () => {
    const targetSectionId = item.dataset.target;
    if (!targetSectionId) return;

    const label = item.querySelector('.menu-label').innerText;
    
    document.getElementById('main-menu').classList.remove('active');
    document.getElementById(targetSectionId).classList.add('active');
    
    document.getElementById('btnBackToMenu').style.visibility = 'visible';
    document.getElementById('appTitle').innerText = label;

    // Cargas automáticas al abrir vistas
    if (targetSectionId === 'sec-categories') loadCategories();
    if (targetSectionId === 'sec-tools') { loadToolSelects(); loadTools(); }
    if (targetSectionId === 'sec-reports') loadReportFilters();
    if (targetSectionId === 'sec-stats') loadStatsDashboard();
  });
});

document.getElementById('btnBackToMenu').addEventListener('click', () => {
  document.querySelectorAll('.section-content').forEach(sec => sec.classList.remove('active'));
  document.getElementById('main-menu').classList.add('active');
  document.getElementById('btnBackToMenu').style.visibility = 'hidden';
  document.getElementById('appTitle').innerText = '🛠️ Control de Inventario';
});

// Captura de instalación PWA
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); deferredPrompt = e;
});

document.getElementById('menuInstallBtn').addEventListener('click', async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') showStatus('✅ ¡App instalada con éxito!', 3000);
    deferredPrompt = null;
  } else {
    document.getElementById('pwaHelpModal').classList.add('open');
  }
});

document.getElementById('closePwaHelpBtn').addEventListener('click', () => {
  document.getElementById('pwaHelpModal').classList.remove('open');
});

// ========== MÓDULO: CATEGORÍAS (CRUD) ==========
async function loadCategories() {
  const categories = await db.categories.toArray();
  const container = document.getElementById('categoryList');
  
  if (categories.length === 0) {
    container.innerHTML = '<p>No hay categorías registradas.</p>';
    return;
  }

  container.innerHTML = categories.map(c => `
    <div class="person-item">
      <div class="person-info">
        <div class="nombre">📁 ${escapeHtml(c.nombre)}</div>
      </div>
      <div class="action-buttons">
        <button class="delete-category btn-action delete" data-id="${c.id}">Eliminar</button>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.delete-category').forEach(btn => {
    btn.addEventListener('click', async () => {
      if(!confirm('¿Eliminar esta categoría? Las herramientas asociadas se quedarán sin categoría.')) return;
      const id = parseInt(btn.dataset.id);
      await db.categories.delete(id);
      await db.tools.where('categoriaId').equals(id).modify({ categoriaId: "" });
      loadCategories();
      showStatus('Categoría eliminada', 1500);
    });
  });
}

document.getElementById('addCategoryBtn').addEventListener('click', async () => {
  const nombre = document.getElementById('categoryName').value.trim();
  if (!nombre) { showStatus('Escribe un nombre válido', 2000); return; }
  
  await db.categories.add({ nombre });
  document.getElementById('categoryName').value = '';
  loadCategories();
  showStatus('Categoría añadida', 1500);
});

// ========== MÓDULO: HERRAMIENTAS (CRUD) ==========
async function loadToolSelects() {
  const categories = await db.categories.toArray();
  const selectAdd = document.getElementById('toolCategorySelect');
  const selectEdit = document.getElementById('editToolCategorySelect');
  
  const optionsHtml = '<option value="">Seleccione una categoría...</option>' + 
    categories.map(c => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('');
  
  selectAdd.innerHTML = optionsHtml;
  selectEdit.innerHTML = optionsHtml;
}

async function loadTools() {
  let tools = await db.tools.toArray();
  const categories = await db.categories.toArray();
  const catMap = new Map(categories.map(c => [c.id, c.nombre]));
  const container = document.getElementById('toolList');

  if (tools.length === 0) {
    container.innerHTML = '<p>No hay herramientas en el inventario.</p>';
    return;
  }

  if (toolSearchQuery.trim() !== '') {
    const q = toolSearchQuery.toLowerCase().trim();
    tools = tools.filter(t => 
      t.nombre.toLowerCase().includes(q) || 
      t.marca.toLowerCase().includes(q) || 
      t.serial.toLowerCase().includes(q)
    );
  }

  container.innerHTML = tools.map(t => `
    <div class="person-item">
      <div class="person-info">
        <div class="nombre"><b>${escapeHtml(t.nombre)}</b> - ${escapeHtml(t.marca)}</div>
        <div class="cedula">Mod: ${escapeHtml(t.modelo)} | Ser: ${escapeHtml(t.serial)}</div>
        <div class="cedula" style="color:#1976D2;">Categoría: ${escapeHtml(catMap.get(parseInt(t.categoriaId)) || 'Ninguna')} | Cantidad: <b>${t.cantidad || 1}</b></div>
      </div>
      <div class="action-buttons">
        <button class="edit-tool btn-action" data-id="${t.id}">Editar</button>
        <button class="delete-tool btn-action delete" data-id="${t.id}">Eliminar</button>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.delete-tool').forEach(btn => {
    btn.addEventListener('click', async () => {
      if(!confirm('¿Eliminar esta herramienta del inventario?')) return;
      const id = parseInt(btn.dataset.id);
      await db.tools.delete(id);
      loadTools();
      showStatus('Herramienta eliminada', 1500);
    });
  });

  document.querySelectorAll('.edit-tool').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = parseInt(btn.dataset.id);
      const t = await db.tools.get(id);
      if (t) {
        document.getElementById('editToolId').value = t.id;
        document.getElementById('editToolName').value = t.nombre;
        document.getElementById('editToolBrand').value = t.marca === 'S/M' ? '' : t.marca;
        document.getElementById('editToolModel').value = t.modelo === 'S/M' ? '' : t.modelo;
        document.getElementById('editToolSerial').value = t.serial === 'S/S' ? '' : t.serial;
        document.getElementById('editToolQty').value = t.cantidad || 1;
        document.getElementById('editToolCategorySelect').value = t.categoriaId;
        document.getElementById('editToolDate').value = t.fechaAdquisicion === '—' ? '' : t.fechaAdquisicion;
        document.getElementById('editToolModal').classList.add('open');
      }
    });
  });
}

document.getElementById('searchToolInput').addEventListener('input', (e) => {
  toolSearchQuery = e.target.value;
  loadTools();
});

document.getElementById('addToolBtn').addEventListener('click', async () => {
  const nombre = document.getElementById('toolName').value.trim();
  const brand = document.getElementById('toolBrand').value.trim() || 'S/M';
  const model = document.getElementById('toolModel').value.trim() || 'S/M';
  const serial = document.getElementById('toolSerial').value.trim() || 'S/S';
  const qty = parseInt(document.getElementById('toolQty').value) || 1;
  const categoriaId = document.getElementById('toolCategorySelect').value;
  const fechaAdquisicion = document.getElementById('toolDate').value || '—';

  if (!nombre) { showStatus('⚠️ El nombre de la herramienta es obligatorio', 2000); return; }
  
  if (serial !== 'S/S') {
    const existe = await db.tools.where('serial').equals(serial).first();
    if (existe) { showStatus('⚠️ Ya existe una herramienta registrada con ese serial', 2500); return; }
  }

  await db.tools.add({
    nombre, marca: brand, modelo: model, serial, cantidad: qty,
    categoriaId: categoriaId ? parseInt(categoriaId) : "", fechaAdquisicion
  });

  ['toolName', 'toolBrand', 'toolModel', 'toolSerial', 'toolCategorySelect', 'toolDate'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('toolQty').value = 1;

  loadTools();
  showStatus('🔧 Herramienta registrada con éxito', 1500);
});

document.getElementById('cancelEditBtn').addEventListener('click', () => {
  document.getElementById('editToolModal').classList.remove('open');
});

document.getElementById('saveEditBtn').addEventListener('click', async () => {
  const id = parseInt(document.getElementById('editToolId').value);
  const nombre = document.getElementById('editToolName').value.trim();
  const brand = document.getElementById('editToolBrand').value.trim() || 'S/M';
  const model = document.getElementById('editToolModel').value.trim() || 'S/M';
  const serial = document.getElementById('editToolSerial').value.trim() || 'S/S';
  const qty = parseInt(document.getElementById('editToolQty').value) || 1;
  const catId = document.getElementById('editToolCategorySelect').value;
  const fecha = document.getElementById('editToolDate').value || '—';

  if (!nombre) { showStatus('⚠️ El nombre no puede quedar vacío', 2000); return; }

  if (serial !== 'S/S') {
    const existe = await db.tools.where('serial').equals(serial).first();
    if (existe && existe.id !== id) {
      showStatus('⚠️ El serial ya belongs a otra herramienta', 2500);
      return;
    }
  }

  await db.tools.update(id, {
    nombre, marca: brand, modelo: model, serial, cantidad: qty,
    categoriaId: catId ? parseInt(catId) : "", fechaAdquisicion: fecha
  });

  document.getElementById('editToolModal').classList.remove('open');
  loadTools();
  showStatus('Cambios guardados con éxito', 1500);
});

// ========== MÓDULO: ESTADÍSTICAS POR CATEGORÍA ==========
async function loadStatsDashboard() {
  const totalCategories = await db.categories.count();
  const tools = await db.tools.toArray();
  const totalToolsTypes = tools.length;
  
  // Sumatoria total de todas las existencias físicas individuales
  const totalQtyUnits = tools.reduce((sum, t) => sum + (t.cantidad || 1), 0);

  document.getElementById('stat-total-categories').innerText = totalCategories;
  document.getElementById('stat-total-tools').innerText = totalToolsTypes;
  document.getElementById('stat-total-qty').innerText = totalQtyUnits;

  const categories = await db.categories.toArray();
  const container = document.getElementById('statsCategoriesResult');

  if (categories.length === 0) {
    container.innerHTML = '<p>No hay categorías para procesar métricas.</p>';
    return;
  }

  container.innerHTML = categories.map(c => {
    const catTools = tools.filter(t => parseInt(t.categoriaId) === c.id);
    const countItems = catTools.length;
    const countQty = catTools.reduce((sum, t) => sum + (t.cantidad || 1), 0);
    
    return `
      <div style="display:flex; justify-content:space-between; padding:10px; border-bottom:1px solid #eee; background:#f9f9f9; margin-bottom:4px; border-radius:4px; font-size:0.9rem;">
        <span>📁 <b>${escapeHtml(c.nombre)}</b> <span style="color:#757575; font-size:0.8rem;">(${countItems} ref.)</span></span>
        <span style="font-weight:bold; color:#2E7D32;">${countQty} uds.</span>
      </div>
    `;
  }).join('');
}

// ========== MÓDULO: REPORTES COMPLETA EN PDF ==========
async function loadReportFilters() {
  const categories = await db.categories.toArray();
  const select = document.getElementById('reportCategoryFilter');
  select.innerHTML = '<option value="all">-- Todas las Categorías (Inventario General) --</option>' + 
    categories.map(c => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('');
}

document.getElementById('generatePdfBtn').addEventListener('click', async () => {
  const filter = document.getElementById('reportCategoryFilter').value;
  let tools = await db.tools.toArray();
  const categories = await db.categories.toArray();
  const catMap = new Map(categories.map(c => [c.id, c.nombre]));

  let tituloReporte = "REPORTE GENERAL DE INVENTARIO DE BIENES";

  if (filter !== 'all') {
    const targetId = parseInt(filter);
    tools = tools.filter(t => t.categoriaId === targetId);
    const catNombre = catMap.get(targetId) || "Desconocida";
    tituloReporte = `BALANCE DE INVENTARIO: ${catNombre.toUpperCase()}`;
  }

  if (tools.length === 0) { 
    showStatus('⚠️ No existen herramientas registradas bajo este criterio para imprimir', 2500); 
    return; 
  }

  const totalFisicoReporte = tools.reduce((sum, t) => sum + (t.cantidad || 1), 0);

  // ALINEACIÓN TOTALMENTE REDISEÑADA EN UN 100% PARA INCLUIR LA COLUMNA CANTIDAD (CANT)
  let filasHtml = tools.map((t, idx) => {
    const marcaModelo = (t.marca === 'S/M' && t.modelo === 'S/M') 
      ? 'Sin datos de marca/modelo' 
      : `Marca: ${t.marca === 'S/M' ? 'Genérico' : t.marca} | Mod: ${t.modelo === 'S/M' ? 'S/Mod' : t.modelo}`;
    
    return `
      <tr>
        <td style="width: 6%; text-align: center; font-family: monospace; font-weight: bold;">
          ${String(idx + 1).padStart(3, '0')}
        </td>
        
        <td style="width: 38%;">
          <div style="font-weight: 700; color: #111;">${escapeHtml(t.nombre)}</div>
          <div class="print-subtext">${escapeHtml(marcaModelo)}</div>
        </td>
        
        <td style="width: 21%; font-family: monospace; font-weight: 500; font-size: 8.5pt;">
          ${t.serial === 'S/S' ? '<span style="color: #777; font-style: italic;">[SIN SERIAL]</span>' : escapeHtml(t.serial)}
        </td>
        
        <td style="width: 15%; font-weight: 500;">
          ${escapeHtml(catMap.get(parseInt(t.categoriaId)) || 'Sin categoría')}
        </td>

        <td style="width: 8%; text-align: center; font-weight: bold; font-family: monospace; font-size: 10pt; color: #1976D2;">
          ${t.cantidad || 1}
        </td>
        
        <td style="width: 12%; text-align: center; font-family: monospace; font-size: 8.5pt;">
          ${t.fechaAdquisicion === '—' ? 'No reg.' : t.fechaAdquisicion}
        </td>
      </tr>
    `;
  }).join('');

  // Estructura limpia inyectada al contenedor dedicado de impresión
  document.getElementById('printArea').innerHTML = `
    <div class="print-header">
      <div class="print-title-container">
        <h1 class="print-main-title">${tituloReporte}</h1>
        <p class="print-subtitle">Sistema Local Integrado de Control de Bienes Públicos y Activos</p>
      </div>
      <div class="print-date-badge">
        <strong>Fecha de Emisión:</strong><br>${getFormattedCurrentDate()}<br>
        <strong>Estado de Datos:</strong> Local (Sincronizado)
      </div>
    </div>

    <div class="print-summary-grid">
      <div class="print-summary-card">
        <span class="print-card-val">${totalFisicoReporte}</span>
        <span class="print-card-lbl">Total Unidades Físicas Existentes</span>
      </div>
      <div class="print-summary-card" style="border-top-color: #2E7D32;">
        <span class="print-card-val">${filter === 'all' ? categories.length : '01'}</span>
        <span class="print-card-lbl">Categorías Auditadas</span>
      </div>
    </div>

    <table class="print-table-report">
      <thead>
        <tr>
          <th style="width: 6%; text-align: center;">Ítem</th>
          <th style="width: 38%;">Descripción del Activo / Herramienta</th>
          <th style="width: 21%;">Identificador / Serial Único</th>
          <th style="width: 15%;">Categoría</th>
          <th style="width: 8%; text-align: center;">Cant</th>
          <th style="width: 12%; text-align: center;">Adquisición</th>
        </tr>
      </thead>
      <tbody>
        ${filasHtml}
      </tbody>
    </table>

    <div class="print-footer-signatures">
      <div class="print-signature-box">
        <div class="print-line"></div>
        <p><strong>Responsable del Almacén</strong></p>
        <p class="print-signature-sub">Revisión y Custodia de Herramientas</p>
      </div>
      <div class="print-signature-box">
        <div class="print-line"></div>
        <p><strong>Dirección de Bienes Públicos</strong></p>
        <p class="print-signature-sub">Verificación, Control Técnico y Sello</p>
      </div>
    </div>
  `;
  
  window.print();
});

// ========== MÓDULO: RESPALDOS Y CARGA DE DATOS (JSON) ==========
function triggerFileDownload(jsonData, defaultFileName) {
  const blob = new Blob([JSON.stringify(jsonData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = defaultFileName;
  document.body.appendChild(anchor);
  anchor.click(); document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

document.getElementById('btnBackupAll').addEventListener('click', async () => {
  const categories = await db.categories.toArray();
  const tools = await db.tools.toArray();

  const backupData = {
    tipoRespaldo: "inventario_herramientas_total",
    fechaExportacion: new Date().toISOString(),
    tablas: { categories, tools }
  };

  const fileName = `RespaldoInventario-Total-${getFormattedCurrentDate()}.json`;
  triggerFileDownload(backupData, fileName);
  showStatus('📦 Respaldo del inventario descargado', 2500);
});

document.getElementById('btnTriggerFileInput').addEventListener('click', () => {
  document.getElementById('importFileInput').click();
});

document.getElementById('importFileInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  document.getElementById('selectedFileInfo').innerText = `📄 ${file.name} (${(file.size / 1024).toFixed(2)} KB)`;
  
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      loadedBackupData = JSON.parse(evt.target.result);
      if (loadedBackupData.tipoRespaldo === "inventario_herramientas_total" && loadedBackupData.tablas) {
        document.getElementById('btnProcessImport').style.display = 'block';
        showStatus('✅ Archivo analizado correctamente', 2000);
      } else {
        throw new Error("Estructura inválida");
      }
    } catch(err) {
      loadedBackupData = null;
      document.getElementById('btnProcessImport').style.display = 'none';
      document.getElementById('selectedFileInfo').innerText = '❌ Archivo incompatible';
      showStatus('❌ Archivo erróneo', 3000);
    }
  };
  reader.readAsText(file);
});

document.getElementById('btnProcessImport').addEventListener('click', async () => {
  if (!loadedBackupData) return;

  if (confirm('¿Integrar estos datos de respaldo al almacén local? Se respetarán registros existentes.')) {
    try {
      for (let c of loadedBackupData.tablas.categories) {
        let existe = await db.categories.where('nombre').equals(c.nombre).first();
        if (!existe) { await db.categories.add({ nombre: c.nombre }); }
      }

      const freshCategories = await db.categories.toArray();
      const freshCatMap = new Map(freshCategories.map(cat => [cat.nombre, cat.id]));
      const oldCatMap = new Map(loadedBackupData.tablas.categories.map(cat => [cat.id, cat.nombre]));

      let countTools = 0;
      for (let t of loadedBackupData.tablas.tools) {
        let querySerial = t.serial || 'S/S';
        let existeTool = false;

        if (querySerial !== 'S/S') {
          let check = await db.tools.where('serial').equals(querySerial).first();
          if (check) existeTool = true;
        }

        if (!existeTool) {
          const nombreCategoriaOriginal = oldCatMap.get(t.categoriaId);
          const nuevoCategoriaId = freshCatMap.get(nombreCategoriaOriginal) || "";

          await db.tools.add({
            nombre: t.nombre,
            marca: t.marca || 'S/M',
            modelo: t.modelo || 'S/M',
            serial: querySerial,
            cantidad: parseInt(t.cantidad) || 1,
            categoriaId: nuevoCategoriaId,
            fechaAdquisicion: t.fechaAdquisicion || '—'
          });
          countTools++;
        }
      }

      showStatus(`⚡ Procesado: ${countTools} herramientas importadas con éxito`, 3500);
      document.getElementById('importFileInput').value = '';
      document.getElementById('selectedFileInfo').innerText = 'Ningún archivo seleccionado';
      document.getElementById('btnProcessImport').style.display = 'none';
      loadedBackupData = null;

    } catch (err) {
      console.error(err);
      showStatus('❌ Error al integrar base de datos', 3000);
    }
  }
});

// ========== RESET TOTAL DE LA BASE DE DATOS ==========
document.getElementById('resetAllDataBtn').addEventListener('click', async () => {
  if (!confirm('⚠️ ¿ESTÁS SEGURO? Se borrará PERMANENTEMENTE todo el catálogo de herramientas y categorías.')) return;
  if (!confirm('🚨 ¿Confirmación final? Perderás todo el inventario si no has descargado un respaldo JSON.')) return;

  try {
    await db.tools.clear();
    await db.categories.clear();
    showStatus('🔥 Datos de inventario eliminados con éxito', 3500);
    setTimeout(() => { document.getElementById('btnBackToMenu').click(); }, 1000);
  } catch (error) {
    showStatus('❌ Error al resetear base de datos local', 3000);
  }
});

// ========== UTILIDADES GENERALES ==========
function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>'"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[m]));
}

function showStatus(msg, duration) {
  const div = document.getElementById('statusMsg');
  div.innerText = msg; div.classList.add('show');
  setTimeout(() => div.classList.remove('show'), duration);
}
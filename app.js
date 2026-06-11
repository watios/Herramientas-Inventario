// Inicializar base de datos con IndexedDB de Dexie
const db = new Dexie('AsistenciaDB');

// CLAVE OPTIMIZACIÓN OPCIÓN 3: Añadimos la tabla 'localBackups' para el historial interno
db.version(5).stores({
  persons: '++id, &cedula, nombre, sexo',
  attendance: '++id, personId, date, [personId+date], estado, hora',
  settings: 'key, value',
  localBackups: '++id, timestamp, dateString' // Almacena respaldos automáticos locales
});

let deferredPrompt = null; 
let searchFilterQuery = ''; 
let workingDays = [1, 2, 3, 4, 5]; // Lunes a Viernes por defecto

// ========== FUNCIÓN AUXILIAR: SANEAR CÉDULA ==========
function sanitizeCedula(cedulaStr) {
  if (!cedulaStr) return '';
  return cedulaStr.toString().replace(/[\s\.\-_VvEe]/g, '').trim();
}

// ========== FUNCIÓN AUXILIAR: FECHA ACTUAL ==========
function getFormattedCurrentDate() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// ========== SEGURIDAD: SOLICITAR ALMACENAMIENTO PERSISTENTE ==========
async function requestPersistentStorage() {
  if (navigator.storage && navigator.storage.persist) {
    try {
      const isPersisted = await navigator.storage.persisted();
      console.log(`[Almacenamiento] ¿Ya es persistente?: ${isPersisted}`);
      
      if (!isPersisted) {
        const granted = await navigator.storage.persist();
        if (granted) {
          console.log("✅ [Almacenamiento] El sistema operativo otorgó almacenamiento PERSISTENTE protegido.");
        } else {
          console.warn("⚠️ [Almacenamiento] El sistema denegó la persistencia automática. Los datos podrían peligro si el disco se llena.");
        }
      }
    } catch (error) {
      console.error("Error al solicitar persistencia de almacenamiento:", error);
    }
  }
}

// ========== SEGURIDAD: SISTEMA DE RESPALDOS AUTOMÁTICOS INTERNOS ==========
async function generateAutomaticBackup() {
  try {
    // 1. Extraer todos los datos actuales de la DB local
    const persons = await db.persons.toArray();
    const attendance = await db.attendance.toArray();
    const settings = await db.settings.toArray();

    // Si no hay datos, no tiene sentido respaldar un estado vacío inicial
    if (persons.length === 0 && attendance.length === 0) return;

    const backupPayload = {
      version: 5,
      date: new Date().toISOString(),
      data: { persons, attendance, settings }
    };

    const d = new Date();
    const dateString = `${d.toLocaleDateString()} ${d.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;

    // 2. Guardar el nuevo respaldo en la tabla interna de Dexie
    await db.localBackups.add({
      timestamp: Date.now(),
      dateString: dateString,
      jsonString: JSON.stringify(backupPayload)
    });

    // 3. Mantener ÚNICAMENTE los últimos 3 respaldos para no saturar el almacenamiento del teléfono
    const allBackups = await db.localBackups.orderBy('timestamp').toArray();
    if (allBackups.length > 3) {
      const quantityToRemove = allBackups.length - 3;
      for (let i = 0; i < quantityToRemove; i++) {
        await db.localBackups.delete(allBackups[i].id);
      }
    }
    
    console.log("🔒 [Respaldo] Copia de seguridad interna generada y rotada correctamente.");
    if (typeof loadLocalBackupsTable === 'function') loadLocalBackupsTable(); // Actualiza la UI si existe la tabla

  } catch (error) {
    console.error("Error generando respaldo automático:", error);
  }
}

// ========== RESTAURAR RESPALDO INTERNO SELECCIONADO ==========
async function restoreLocalBackupById(id) {
  const backup = await db.localBackups.get(id);
  if (!backup) return;

  if (!confirm(`⚠️ ¿Estás seguro de que deseas restaurar el respaldo del día [${backup.dateString}]?\nSe sobrescribirán todos los datos actuales.`)) {
    return;
  }

  try {
    const backupData = JSON.parse(backup.jsonString);
    
    // Limpiar tablas actuales de datos operativos
    await db.persons.clear();
    await db.attendance.clear();
    await db.settings.clear();

    // Insertar datos del respaldo
    if (backupData.data.persons.length > 0) await db.persons.bulkAdd(backupData.data.persons);
    if (backupData.data.attendance.length > 0) await db.attendance.bulkAdd(backupData.data.attendance);
    if (backupData.data.settings.length > 0) await db.settings.bulkPut(backupData.data.settings);

    showStatus("✅ Base de datos restaurada con éxito desde el historial local.", 3500);
    setTimeout(() => window.location.reload(), 1500);
  } catch (error) {
    console.error(error);
    showStatus("❌ Error crítico al restaurar el respaldo interno.", 3000);
  }
}

// ========== RENDERIZAR TABLA DE RESPALDOS EN LA UI DE CONFIGURACIÓN ==========
async function loadLocalBackupsTable() {
  const container = document.getElementById('localBackupsContainer');
  if (!container) return;

  try {
    const backups = await db.localBackups.orderBy('timestamp').reverse().toArray();
    
    if (backups.length === 0) {
      container.innerHTML = `<p class="sub-info">No hay respaldos automáticos generados todavía.</p>`;
      return;
    }

    let html = `
      <table class="report-table" style="margin-top: 10px; font-size: 0.9rem;">
        <thead>
          <tr>
            <th>Fecha/Hora del Respaldo</th>
            <th style="text-align: center;">Acción</th>
          </tr>
        </thead>
        <tbody>
    `;

    backups.forEach(b => {
      html += `
        <tr>
          <td>📅 ${b.dateString} <span style="font-size:0.75rem; color:var(--text-light);">(Auto)</span></td>
          <td style="text-align: center;">
            <button class="btn-action edit" onclick="restoreLocalBackupById(${b.id})" style="padding: 4px 8px; font-size:0.8rem;">🔄 Restaurar</button>
          </td>
        </tr>
      `;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;

  } catch (error) {
    console.error("Error al cargar la tabla de respaldos:", error);
  }
}

// ========== INICIALIZACIÓN DE LA APLICACIÓN ==========
document.addEventListener('DOMContentLoaded', async () => {
  // 1. Solicitar blindaje de almacenamiento al sistema operativo
  await requestPersistentStorage();
  
  // 2. Generar un respaldo preventivo de seguridad al arrancar la app
  await generateAutomaticBackup();
  
  // 3. Cargar las vistas iniciales
  if (document.getElementById('personListContainer')) loadPersons();
  if (document.getElementById('localBackupsContainer')) loadLocalBackupsTable();
});

// ========== CARGA Y FILTRADO EFICIENTE DE PERSONAL ==========
async function loadPersons() {
  const personListContainer = document.getElementById('personListContainer');
  if (!personListContainer) return;

  personListContainer.innerHTML = '<div class="loading-spinner">Cargando personal...</div>';

  try {
    let persons = [];
    const query = searchFilterQuery.trim();

    if (query !== '') {
      const cleanQuery = sanitizeCedula(query);
      const matchesByName = await db.persons.where('nombre').startsWithIgnoreCase(query).toArray();
      const matchesByCedula = await db.persons.where('cedula').startsWith(cleanQuery).toArray();
      
      const uniqueMap = new Map();
      [...matchesByName, ...matchesByCedula].forEach(p => uniqueMap.set(p.id, p));
      persons = Array.from(uniqueMap.values());
    } else {
      persons = await db.persons.orderBy('nombre').toArray();
    }

    if (persons.length === 0) {
      personListContainer.innerHTML = `
        <div class="empty-state">
          <p>⚠️ No se encontraron personas registradas${query ? ' que coincidan con la búsqueda' : ''}.</p>
        </div>`;
      return;
    }

    personListContainer.innerHTML = '';
    persons.forEach(person => {
      const card = document.createElement('div');
      card.className = 'person-card';
      card.innerHTML = `
        <div class="person-info">
          <span class="person-avatar">${person.sexo === 'F' ? '👩‍💼' : '👨‍💼'}</span>
          <div>
            <h4 class="person-name">${escapeHtml(person.nombre)}</h4>
            <p class="person-sub">C.I.: ${escapeHtml(person.cedula)} | Sexo: ${person.sexo}</p>
          </div>
        </div>
        <div class="person-actions">
          <button class="btn-action edit" onclick="openEditPersonModal(${person.id}, '${escapeHtml(person.nombre)}', '${escapeHtml(person.cedula)}', '${person.sexo}')" title="Editar">✏️</button>
          <button class="btn-action delete" onclick="deletePerson(${person.id}, '${escapeHtml(person.nombre)}')" title="Eliminar">🗑️</button>
        </div>
      `;
      personListContainer.appendChild(card);
    });

  } catch (error) {
    console.error("Error cargando personal:", error);
    personListContainer.innerHTML = '<div class="error-state">❌ Error al cargar la lista de personal.</div>';
  }
}

// ========== GUARDAR NUEVA PERSONA CON AUTO-RESPALDO ==========
document.getElementById('formAddPerson')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const nameInput = document.getElementById('personName');
  const cedulaInput = document.getElementById('personCedula');
  const sexoInput = document.getElementById('personSexo');

  const nombre = nameInput.value.trim();
  const rawCedula = cedulaInput.value.trim();
  const sexo = sexoInput.value;

  if (!nombre || !rawCedula) {
    showStatus('⚠️ Por favor rellene todos los campos obligatorios', 3000);
    return;
  }

  const cedula = sanitizeCedula(rawCedula);

  try {
    const existing = await db.persons.where('cedula').equals(cedula).first();
    if (existing) {
      showStatus(`🚫 La cédula ${rawCedula} ya se encuentra registrada.`, 3500);
      return;
    }

    await db.persons.add({ nombre, cedula, sexo });
    showStatus('✅ Persona agregada correctamente', 2500);

    nameInput.value = '';
    cedulaInput.value = '';
    sexoInput.selectedIndex = 0;

    // Ejecutar flujo de actualización y crear punto de restauración por el cambio estructural
    loadPersons();
    await generateAutomaticBackup();
  } catch (error) {
    console.error(error);
    showStatus('❌ Error al guardar en la base de datos local', 3000);
  }
});

// ========== BUSCADOR CON DEBOUNCE ==========
let searchTimeout;
document.getElementById('inputSearchPerson')?.addEventListener('input', (e) => {
  searchFilterQuery = e.target.value;
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    loadPersons();
  }, 200);
});

// ========== REGISTRO DEL SERVICE WORKER ==========
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => {
        console.log('Service Worker registrado con éxito en alcance: ', reg.scope);
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              showStatus('🔄 Nueva versión detectada. Actualizando interfaz...', 4000);
              setTimeout(() => window.location.reload(), 1500);
            }
          });
        });
      })
      .catch(err => console.error('Error al registrar el Service Worker: ', err));
  });
}

// ========== RESETEAR TODA LA BASE DE DATOS ==========
document.getElementById('resetAllDataBtn')?.addEventListener('click', async () => {
  if (!confirm('⚠️ ¿ESTÁS SEGURO? Esta acción borrará de forma PERMANENTE a todo el personal registrado y el historial de asistencias.')) return;
  if (!confirm('🚨 ¿Confirmar reseteo total? Perderás todos los datos locales si no has descargado un respaldo.')) return;

  try {
    await db.persons.clear();
    await db.attendance.clear();
    await db.settings.clear();
    await db.localBackups.clear(); // Limpia también el historial interno de copias

    workingDays = [1, 2, 3, 4, 5];
    await db.settings.put({ key: 'workingDays', value: workingDays });
    
    showStatus('🔥 Todos los datos han sido eliminados con éxito', 3500);
    setTimeout(() => window.location.reload(), 1200);
  } catch (error) {
    console.error(error);
    showStatus('❌ Error al intentar resetear la base de datos', 3000);
  }
});

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>'\"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[m]));
}

function showStatus(msg, duration = 3000) {
  const toast = document.getElementById('statusToast') || createToastElement();
  toast.textContent = msg;
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), duration);
}

function createToastElement() {
  const el = document.createElement('div');
  el.id = 'statusToast';
  el.className = 'status-toast';
  document.body.appendChild(el);
  return el;
}
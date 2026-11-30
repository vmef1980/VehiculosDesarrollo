// CONFIGURACIÓN CENTRALIZADA CON VARIABLE DE VERSIÓN INCLUIDA
    const CONFIG = {
      title: "Documentos Vehiculares",
      brand: "TECH® | RdeG | 2026",
      version: "v8.0.0",
      logo: "img/Tech-logo.svg",
      phone: "50241084481",
      waMsg: "Hola TECH®, solicito soporte para el ID: ",
      waCommercialMsg: "Hola TECH®, deseo información de sus productos. Vengo de la aplicación de Gestión Documental Vehicular.",
      // TODO: reemplaza este valor por el link "Publicar en la web" de la
      // pestaña "Changelog" de tu Google Sheet (Archivo > Compartir >
      // Publicar en la web > elige la pestaña "Changelog", NO el documento
      // completo > formato CSV > Publicar). Es información pública sin
      // datos de clientes, así que no pasa por el backend seguro.
      // Columnas esperadas en esa pestaña: version | fecha | titulo | descripcion
      changelogCsvUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSZah1DN6oRs_TNYw_dScsbpDmG9PL_hxVaVWZfzejdGTNzkaIw8BhJSBVp6ygnejLr1lRUFUGfMRSu/pub?gid=97791990&single=true&output=csv"
      // NOTA: el antiguo "csvUrl" general (CSV de toda la hoja de clientes)
      // se eliminó a propósito. Ese CSV exponía en el navegador el PIN y
      // los documentos de TODOS los clientes, no solo del que abría el
      // portal. Ahora esos datos solo salen del servidor (Apps Script)
      // después de un login válido. El changelogCsvUrl de arriba es un
      // caso distinto: son solo notas de versión, sin datos sensibles.
    };

    // ==========================================
    // NOVEDADES DEL SISTEMA / CHANGELOG
    // Ya NO se edita aquí. Se carga en runtime desde la pestaña
    // "Changelog" del Google Sheet (ver fetchChangelog()). Este arreglo
    // es solo un respaldo para que el panel nunca se vea vacío si todavía
    // no configuraste changelogCsvUrl o si la carga falla.
    // ==========================================
    const FALLBACK_NEWS = [
      {
        version: "v6.0.0",
        date: "2026-07-24",
        icon: "bi-clock-history",
        title: "Bienvenido al historial de novedades",
        desc: "Publica tus próximas actualizaciones en la pestaña \"Changelog\" de tu Google Sheet y van a aparecer aquí automáticamente, sin tocar código."
      }
    ];

    // Se llena en runtime al cargar el changelog publicado.
    let SYSTEM_NEWS = FALLBACK_NEWS;

    // Trae el historial de versiones desde la pestaña "Changelog" publicada
    // como CSV. No requiere login: es información pública sin datos de
    // clientes. Si falla o no está configurado, se queda con FALLBACK_NEWS.
    async function fetchChangelog() {
      if (!CONFIG.changelogCsvUrl || CONFIG.changelogCsvUrl.startsWith("PON_AQUI")) {
        return;
      }
      try {
        const resp = await fetchWithTimeout(CONFIG.changelogCsvUrl);
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const text = await resp.text();
        const rows = csvToJSON(text);

        const parsed = rows
          .filter(r => r.version && r.titulo)
          .map(r => ({
            version: r.version.trim(),
            date: (r.fecha || "").trim(),
            title: r.titulo.trim(),
            desc: (r.descripcion || "").trim(),
            icon: "bi-stars"
          }));

        if (parsed.length > 0) {
          parsed.sort((a, b) => new Date(b.date) - new Date(a.date));
          SYSTEM_NEWS = parsed;
          cacheSet(localStorage, CHANGELOG_CACHE_KEY, parsed);
        }
      } catch (e) {
        console.error("No se pudo cargar el changelog, usando respaldo local.", e);
      }
    }

    let currentRotation = 0;
    let globalStructure = {};
    let globalIdURL = "";

    // Catálogo de tipos de placa de Guatemala, según el prefijo de letras.
    // icon = ícono de Bootstrap Icons que se muestra en la tarjeta del vehículo.
    // emoji = se usa en el selector de vehículos (un <select> no admite íconos).
    const PLATE_TYPES = {
      P:   { label: "Particular",  icon: "bi-car-front-fill",   emoji: "🚗", desc: "Vehículo privado de uso personal" },
      A:   { label: "Alquiler",    icon: "bi-taxi-front-fill",  emoji: "🚕", desc: "Vehículo de alquiler (taxi, transporte por tarifa)" },
      C:   { label: "Comercial",   icon: "bi-truck-front-fill", emoji: "🚚", desc: "Transporte extraurbano de personas, carga y escolar; vehículo de empresa" },
      U:   { label: "Urbano",      icon: "bi-bus-front-fill",   emoji: "🚌", desc: "Transporte público urbano colectivo (bus urbano)" },
      M:   { label: "Motocicleta", icon: "svg:moto",           emoji: "🏍️", desc: "Motocicleta o ciclomotor (placa reducida)" },
      MT:  { label: "Mototaxi",    icon: "svg:mototaxi",       emoji: "🛺", desc: "Vehículo de tres ruedas para transporte público" },
      TC:  { label: "Remolque",    icon: "bi-truck-flatbed",    emoji: "🚛", desc: "Remolque o semirremolque (vehículo de arrastre)" },
      TCR: { label: "Tractor",     icon: "svg:tractor",        emoji: "🚜", desc: "Tractor agrícola, industrial o de construcción" },
      TE:  { label: "Extraurbano", icon: "bi-bus-front-fill",   emoji: "🚌", desc: "Transporte extraurbano de pasajeros o carga" },
      O:   { label: "Oficial",     icon: "bi-bank2",            emoji: "🏛️", desc: "Vehículo del Estado" },
      CD:  { label: "Diplomático", icon: "bi-flag-fill",        emoji: "🏳️", desc: "Misión diplomática o funcionario" },
      CC:  { label: "Consular",    icon: "bi-flag-fill",        emoji: "🏳️", desc: "Misión consular" },
      MI:  { label: "Misión Int.", icon: "bi-globe-americas",   emoji: "🌐", desc: "Organismo internacional u ONG extranjera" },
      DIS: { label: "Distribuidor",icon: "bi-shop",             emoji: "🏪", desc: "Placa de distribuidor" }
    };
    const DEFAULT_VEHICLE_ICON = "bi-car-front-fill";
    const DEFAULT_VEHICLE_EMOJI = "🚗";

    // Íconos propios para los tipos que Bootstrap Icons no tiene
    // (moto, mototaxi y tractor). Mismo tamaño y color que los demás.
    const CUSTOM_VEHICLE_SVGS = {
      moto: '<circle cx="3.3" cy="11.6" r="2.3"/><circle cx="12.7" cy="11.6" r="2.3"/><path d="M3.3 11.6 6 9.4"/><path d="M5.4 9.6 6.7 7.3h1.6c.6-1.1 1.7-1.4 2.7-.8l.6 1.7-2.3 1.6z" fill="currentColor"/><path d="M4 6.3h3.6l-.4 1H4.4z" fill="currentColor"/><path d="M12.7 11.6 10.8 4.9"/><path d="M10.2 4.6h2"/>',
      mototaxi: '<path d="M1.6 3.6h10.6"/><path d="M2.4 3.6v4"/><path d="M12.2 3.6l1.4 5.6"/><path d="M1.8 7.6h6v3.4h-6z" fill="currentColor"/><path d="M7.8 9.4h6"/><path d="M10.2 6.6h1.8"/><circle cx="4.4" cy="12.3" r="1.6"/><circle cx="12.6" cy="12.3" r="1.6"/>',
      tractor: '<circle cx="4.6" cy="10.6" r="3.3"/><circle cx="4.6" cy="10.6" r=".9"/><circle cx="12.6" cy="12.2" r="1.9"/><path d="M2.6 7.3V2.6h4.2l.9 4.6"/><path d="M7.9 8.2h5.7v2.3"/><path d="M11.6 8.2V5"/>'
    };

    function vehicleIconHtml(icon) {
      if (icon && icon.startsWith('svg:') && CUSTOM_VEHICLE_SVGS[icon.slice(4)]) {
        return `<svg class="vehicle-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CUSTOM_VEHICLE_SVGS[icon.slice(4)]}</svg>`;
      }
      return `<i class="bi ${icon || DEFAULT_VEHICLE_ICON}"></i>`;
    }

    // Extrae el prefijo de letras de la placa (ej. "P123ABC" -> "P",
    // "MT1234" -> "MT") y lo busca en el catálogo de tipos.
    function getPlateTypeInfo(placa) {
      if (!placa) return null;
      const match = placa.trim().toUpperCase().match(/^[A-Z]+/);
      if (!match) return null;
      return PLATE_TYPES[match[0]] || null;
    }

    function hexToRgb(hex) {
      if (!hex) return null;
      hex = hex.trim().replace('#', '');
      if (hex.length === 3) {
        hex = hex.split('').map(c => c + c).join('');
      }
      if (hex.length !== 6) return null;
      const r = parseInt(hex.substring(0, 2), 16);
      const g = parseInt(hex.substring(2, 4), 16);
      const b = parseInt(hex.substring(4, 6), 16);
      if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
      return { r, g, b };
    }

    async function loadInlineLogo() {
      try {
        const resp = await fetch(CONFIG.logo);
        const svgText = await resp.text();
        const headerLogo = document.getElementById('header-logo');
        const pinLogo = document.getElementById('pin-logo');
        if (headerLogo) headerLogo.innerHTML = svgText;
        if (pinLogo) pinLogo.innerHTML = svgText;
      } catch (e) {
        console.error("No se pudo cargar el logo SVG", e);
      }
    }

    // Tiempo máximo de espera por cualquier llamada de red (ms). Antes, si
    // Apps Script tardaba, el loader se quedaba girando indefinidamente.
    const NETWORK_TIMEOUT_MS = 15000;

    function fetchWithTimeout(url, options = {}, timeoutMs = NETWORK_TIMEOUT_MS) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      return fetch(url, { ...options, signal: ctrl.signal }).finally(() => clearTimeout(timer));
    }

    // ---- Caché local (localStorage / sessionStorage) tolerante a errores ----
    function cacheGet(storage, key) {
      try { const v = storage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
    }
    function cacheSet(storage, key, value) {
      try { storage.setItem(key, JSON.stringify(value)); } catch (e) { /* modo privado / cuota llena */ }
    }
    function cacheRemove(storage, key) {
      try { storage.removeItem(key); } catch (e) {}
    }
    const brandCacheKey = id => `brand_${id}`;
    const rowsCacheKey  = id => `rows_${id}`;
    const CHANGELOG_CACHE_KEY = 'changelogCache';

    // reCAPTCHA se descarga SOLO cuando hace falta la pantalla de login.
    // Si el cliente ya tiene sesión, nunca se carga (≈ 300-500 KB menos).
    let recaptchaRequested = false;
    function loadRecaptcha() {
      if (recaptchaRequested) return;
      recaptchaRequested = true;
      const s = document.createElement('script');
      s.src = 'https://www.google.com/recaptcha/api.js';
      s.async = true; s.defer = true;
      document.head.appendChild(s);
    }

    function updateVersionLabel() {
      const fromNews = (SYSTEM_NEWS[0] && SYSTEM_NEWS[0].version) || '';
      const shown = compareVersions(fromNews, CONFIG.version) > 0 ? fromNews : CONFIG.version;
      document.getElementById('footer-version-label').textContent = `PORTAL OFICIAL | ${shown}`;
    }

    function compareVersions(a, b) {
      const pa = String(a || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
      const pb = String(b || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d !== 0) return d;
      }
      return 0;
    }

    function showPinScreen() {
      loadRecaptcha();
      const pinScreen = document.getElementById('pinScreen');
      if (!pinScreen) return;
      pinScreen.style.display = "flex";
      document.body.style.display = "block";
      const pinInput = document.getElementById('pinInput');
      if (pinInput) pinInput.focus();
    }

    async function init() {
      try {
        showLoadingScreen();

        document.getElementById('portal-title').textContent = CONFIG.title;
        document.getElementById('footer-brand').textContent = CONFIG.brand;
        document.getElementById('footer-version-label').textContent = `PORTAL OFICIAL | ${CONFIG.version}`;

        const params = new URLSearchParams(window.location.search);
        globalIdURL = (params.get('id') || '').trim();

        const supportUrl = `https://wa.me/${CONFIG.phone}?text=${encodeURIComponent(CONFIG.waMsg + (globalIdURL || "Desconocido"))}`;
        const commercialUrl = `https://wa.me/${CONFIG.phone}?text=${encodeURIComponent(CONFIG.waCommercialMsg)}`;
        if (document.getElementById('pin-wa-link')) document.getElementById('pin-wa-link').href = supportUrl;
        if (document.getElementById('wa-link')) document.getElementById('wa-link').href = supportUrl;
        if (document.getElementById('commercial-wa-link')) document.getElementById('commercial-wa-link').href = commercialUrl;

        if (!globalIdURL) {
          showErrorMessage("ID Requerido", "Por favor, utiliza un enlace con un ID de cliente válido.");
          return;
        }

        // 1) Colores del cliente desde la caché local: la pantalla ya sale
        //    con su identidad sin esperar al servidor.
        const cachedBrand = cacheGet(localStorage, brandCacheKey(globalIdURL));
        if (cachedBrand) applyBrandTheme(cachedBrand.color, cachedBrand.fondo);

        // 2) Logo y novedades se cargan en segundo plano: ya NO detienen
        //    la apertura del portal (antes había que esperar a todo).
        loadInlineLogo();
        const cachedNews = cacheGet(localStorage, CHANGELOG_CACHE_KEY);
        if (Array.isArray(cachedNews) && cachedNews.length) SYSTEM_NEWS = cachedNews;
        updateVersionLabel();
        checkUnseenNews();
        fetchChangelog().then(() => { updateVersionLabel(); checkUnseenNews(); });

        const storedToken = sessionStorage.getItem(sessionTokenKey(globalIdURL));

        // 3) Sin sesión guardada: se muestra el login de inmediato y el
        //    color de marca se actualiza cuando llegue.
        if (!storedToken) {
          hideLoadingScreen();
          showPinScreen();
          fetchBranding(globalIdURL).then(r => {
            if (r && r.success) {
              applyBrandTheme(r.color, r.fondo);
              cacheSet(localStorage, brandCacheKey(globalIdURL), { color: r.color, fondo: r.fondo });
            }
          });
          return;
        }

        // 4) Con sesión: si ya tenemos los documentos de esta pestaña en
        //    caché, se pintan al instante y se refrescan en segundo plano.
        const cachedRows = cacheGet(sessionStorage, rowsCacheKey(globalIdURL));
        if (Array.isArray(cachedRows)) {
          globalStructure = buildStructureFromRows(cachedRows);
          hideLoadingScreen();
          showPortal();
        }

        const sessionResult = await resumeSession(globalIdURL, storedToken);
        hideLoadingScreen();

        if (sessionResult && sessionResult.success) {
          handleAuthenticatedData(sessionResult);
          showPortal();
        } else if (sessionResult && sessionResult.success === false) {
          // El servidor rechazó el token (expirado o inválido).
          sessionStorage.removeItem(sessionTokenKey(globalIdURL));
          cacheRemove(sessionStorage, rowsCacheKey(globalIdURL));
          if (!Array.isArray(cachedRows)) showPinScreen();
          else window.location.reload();
        } else if (!Array.isArray(cachedRows)) {
          // Error de red sin datos en caché: pedimos login.
          showPinScreen();
        }

      } catch (e) {
        console.error(e);
        showErrorMessage("Error de Carga", "Hubo problemas de comunicación con la base de datos.");
      }
    }

    // Guarda en caché lo que devuelve el servidor tras un login/sesión válidos.
    function handleAuthenticatedData(data) {
      const rows = data.rows || [];
      globalStructure = buildStructureFromRows(rows);
      cacheSet(sessionStorage, rowsCacheKey(globalIdURL), rows);
      if (data.color || data.fondo) {
        applyBrandTheme(data.color, data.fondo);
        cacheSet(localStorage, brandCacheKey(globalIdURL), { color: data.color, fondo: data.fondo });
      }
    }

    // Trae SOLO el color de marca del cliente (nada sensible), para que la
    // pantalla de login ya se vea con su identidad antes de autenticarse.
    async function fetchBranding(id) {
      try {
        const resp = await fetchWithTimeout(SECURE_BACKEND_URL, {
          method: "POST",
          body: JSON.stringify({ action: "branding", clienteId: id })
        });
        return await resp.json();
      } catch (e) {
        console.error("No se pudo cargar el theming del cliente", e);
        return null;
      }
    }

    // Intenta reanudar sesión con el token guardado en este navegador, sin
    // volver a pedir la contraseña. El backend valida el token (firma +
    // expiración) y solo entonces devuelve los documentos de este cliente.
    async function resumeSession(id, token) {
      try {
        const resp = await fetchWithTimeout(SECURE_BACKEND_URL, {
          method: "POST",
          body: JSON.stringify({ action: "session", clienteId: id, sessionToken: token })
        });
        return await resp.json();
      } catch (e) {
        console.error("No se pudo renovar la sesión", e);
        return null;
      }
    }

    function applyBrandTheme(color, fondo) {
      const root = document.documentElement;
      if (color) {
        root.style.setProperty('--brand-color', color);
        const rgb = hexToRgb(color);
        if (rgb) root.style.setProperty('--brand-color-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
      }
      if (fondo) root.style.setProperty('--bg-main', fondo);
    }

    // Reconstruye la estructura propietario > placa > documentos a partir
    // de las filas que devuelve el backend (mismo formato que antes usaba
    // el CSV, pero ahora ya vienen filtradas y sin la columna "pin").
    function buildStructureFromRows(rows) {
      const structure = {};
      rows.forEach(row => {
        const prop = row.propietario || "Información General";
        const placa = row.placa || "S/P";
        if (!structure[prop]) structure[prop] = {};
        if (!structure[prop][placa]) structure[prop][placa] = [];
        structure[prop][placa].push({
          nombre: prettifyDocName(row.nombredoc || "Documento"),
          img: toDisplayImageUrl(row.urlimagen),
          thumb: row.urlminiatura || "",
          // Fecha de caducidad: acepta cualquiera de estos encabezados en la hoja.
          vence: row.vencimiento || row.fechavencimiento || row.caducidad || row.fechacaducidad || row.vence || "",
          pdf: row.urlpdf || "#",
          sat: row.urlsat || "#",
          icon: row.icono || 'bi-file-earmark-text'
        });
      });
      return structure;
    }

    // "TarjetaCirculacion" -> "Tarjeta de Circulación", "Calcomania" -> "Calcomanía".
    // Nombres desconocidos en formato JuntoSinEspacios se separan por mayúsculas.
    const DOC_NAME_MAP = {
      tarjetacirculacion: "Tarjeta de Circulación",
      tarjetadecirculacion: "Tarjeta de Circulación",
      calcomania: "Calcomanía",
      licencia: "Licencia de Conducir",
      licenciaconducir: "Licencia de Conducir",
      seguro: "Póliza de Seguro",
      polizaseguro: "Póliza de Seguro"
    };
    function prettifyDocName(name) {
      const raw = String(name || '').trim();
      const key = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
      if (DOC_NAME_MAP[key]) return DOC_NAME_MAP[key];
      return raw.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 $2');
    }

    function showLoadingScreen() {
      document.body.style.display = "block";
      const loader = document.getElementById('appLoader');
      if (loader) loader.style.display = "flex";
    }

    function hideLoadingScreen() {
      const loader = document.getElementById('appLoader');
      if (loader) loader.style.display = "none";
    }

    function showErrorMessage(title, subtitle) {
      hideLoadingScreen();
      const pinScreen = document.getElementById('pinScreen');
      if (pinScreen) pinScreen.style.display = "none";
      
      document.body.innerHTML = `
        <div style="padding:150px 24px; text-align:center; background:#0b0b0c; color:#fff; min-height:100vh; display:flex; flex-direction:column; justify-content:center; align-items:center;">
          <h2 style="color: #ff4545; font-size:1.4rem; font-weight:800; margin-bottom:8px;">${title}</h2>
          <p style="color:#71717a; font-size:0.9rem;">${subtitle}</p>
        </div>`;
      document.body.style.display = "block";
    }

    const UPLOAD_DOCS_URL = "https://script.google.com/macros/s/AKfycbwCcsxBDJxWKPnKmybNXQ9K-969jWOwQ2sJmbhPHf-aoR75z4mZ-BiDk8BrXrLXs5Pu/exec";

    // ÚNICO endpoint nuevo: reemplaza a CAPTCHA_VERIFY_URL y al anterior
    // CHANGE_PASSWORD_URL. Maneja login, renovación de sesión, branding
    // pública (solo color) y cambio de contraseña. Ver "secure_backend.gs".
    // TODO: reemplaza esta URL por la de tu propio despliegue.
    // v8: backend de la NUEVA base de datos (copia) + imágenes en Google Drive.
    const SECURE_BACKEND_URL = "https://script.google.com/macros/s/AKfycbzdz3mQEkLmwDK5r21_mfZlQT9eGeV-ZEv9FIo6hEmITNceK8myilpjdG5PQ8_kbfOajQ/exec";

    // Clave de sessionStorage donde se guarda el token de sesión (no la
    // contraseña) del cliente actual, para no pedir login en cada recarga.
    function sessionTokenKey(id) { return `sessionToken_${id}`; }

    function clearError() {
      const errorDiv = document.getElementById('pinError');
      if (errorDiv) errorDiv.style.display = 'none';
    }

    function togglePinVisibility() {
      const input = document.getElementById('pinInput');
      const icon = document.getElementById('pinVisibilityIcon');
      if (!input || !icon) return;
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      icon.className = isHidden ? 'bi bi-eye-slash' : 'bi bi-eye';
    }

    async function verifyPin() {
      const inputEv = document.getElementById('pinInput');
      const errorDiv = document.getElementById('pinError');
      if (!inputEv) return;

      const passwordIngresada = inputEv.value.trim();
      if (!passwordIngresada) {
        if (errorDiv) {
          errorDiv.textContent = "Por favor ingresa tu contraseña de acceso.";
          errorDiv.style.display = "block";
        }
        return;
      }

      const captchaToken = (typeof grecaptcha !== 'undefined') ? grecaptcha.getResponse() : "";
      if (!captchaToken) {
        if (errorDiv) {
          errorDiv.textContent = "Por favor marca la casilla 'No soy un robot'.";
          errorDiv.style.display = "block";
        }
        return;
      }

      const unlockBtn = document.querySelector('.btn-unlock');
      if (unlockBtn) { unlockBtn.disabled = true; unlockBtn.textContent = "Verificando..."; }

      try {
        // Un solo llamado al servidor: valida el captcha Y la contraseña,
        // y solo si ambos son correctos devuelve los documentos de ESTE
        // cliente (nunca los de los demás).
        const resp = await fetchWithTimeout(SECURE_BACKEND_URL, {
          method: "POST",
          body: JSON.stringify({
            action: "login",
            clienteId: globalIdURL,
            password: passwordIngresada,
            captchaToken: captchaToken
          })
        });
        const data = await resp.json();

        if (unlockBtn) { unlockBtn.disabled = false; unlockBtn.textContent = "Ingresar"; }

        if (data.success) {
          if (data.sessionToken) {
            sessionStorage.setItem(sessionTokenKey(globalIdURL), data.sessionToken);
          }
          handleAuthenticatedData(data);

          const pinScreen = document.getElementById('pinScreen');
          if (pinScreen) {
            pinScreen.style.transition = "opacity 0.3s ease";
            pinScreen.style.opacity = "0";
            setTimeout(() => {
              pinScreen.style.display = "none";
              showPortal();
            }, 300);
          } else {
            showPortal();
          }
        } else {
          if (errorDiv) {
            errorDiv.textContent = data.message || "La contraseña ingresada es incorrecta. Inténtalo de nuevo.";
            errorDiv.style.display = "block";
            inputEv.style.animation = 'shake 0.3s ease';
            setTimeout(() => { inputEv.style.animation = ''; }, 300);
          }
          inputEv.value = "";
          inputEv.focus();
          if (typeof grecaptcha !== 'undefined') grecaptcha.reset();
        }
      } catch (err) {
        console.error(err);
        if (errorDiv) {
          errorDiv.textContent = "Error al conectar con el servidor. Revisa tu conexión.";
          errorDiv.style.display = "block";
        }
        if (unlockBtn) { unlockBtn.disabled = false; unlockBtn.textContent = "Ingresar"; }
        if (typeof grecaptcha !== 'undefined') grecaptcha.reset();
      }
    }

    function logout() {
      sessionStorage.removeItem(sessionTokenKey(globalIdURL));
      cacheRemove(sessionStorage, rowsCacheKey(globalIdURL));
      window.location.reload();
    }

    function showPortal() {
      const pinScreen = document.getElementById('pinScreen');
      if (pinScreen) pinScreen.style.display = "none";
      renderPortal(globalStructure, globalIdURL);
    }

    // Se usa para parsear el CSV publicado de la pestaña "Changelog"
    // (ver fetchChangelog). El CSV general de clientes ya no se usa
    // (ver comentario en CONFIG), pero esta función de conversión sigue
    // siendo útil para cualquier CSV público que no tenga datos sensibles.
    function csvToJSON(csv) {
      const lines = csv.split(/\r?\n/);
      const result = [];
      if (lines.length === 0 || !lines[0]) return result;
      
      const headers = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/^"|"$/g, ''));
      
      for (let i = 1; i < lines.length; i++) {
        if (!lines[i].trim()) continue;
        const currentline = lines[i].split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
        const obj = {};
        
        headers.forEach((header, index) => {
          let value = currentline[index] ? currentline[index].trim() : "";
          obj[header] = value.replace(/^"|"$/g, ''); 
        });
        result.push(obj);
      }
      return result;
    }

    // Navegación segura sin exponer URLs en la barra inferior del navegador
    function secureRedirect(url) {
      if (url && url !== '#') {
        window.open(url, '_blank', 'noopener');
      }
    }

    // Evita que un nombre de documento/propietario con caracteres como
    // < > " ' rompa el HTML (o inyecte código) al pintarlo.
    function escapeHtml(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // ==========================================
    // FECHA DE CADUCIDAD DE DOCUMENTOS
    // Columna "vencimiento" en la hoja. Formatos aceptados:
    //   2027-07-31  |  31/07/2027  |  31-07-2027  |  celda de fecha de Sheets
    // ==========================================
    const EXPIRY_WARNING_DAYS = 30;   // a partir de cuántos días se avisa "por vencer"

    // PRÓRROGAS OFICIALES
    // En la hoja se deja la fecha que trae impresa el documento. Si esa
    // fecha coincide con "original", el portal usa "extendida" y lo indica.
    // "documentos": a qué documentos aplica (parte del nombre, sin tildes).
    //   Vacío o ausente = a todos.
    // Para una prórroga futura, agrega otra línea; para quitarla, bórrala.
    const EXPIRY_EXTENSIONS = [
      { original: '2026-07-31', extendida: '2026-12-31', motivo: 'Prórroga Decreto 19-2026', documentos: ['calcomania'] }
    ];

    function normalizeText(t) {
      return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function parseExpiryDate(value) {
      const v = String(value || '').trim();
      if (!v) return null;
      let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
      m = v.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);   // formato Guatemala: día/mes/año
      if (m) {
        const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
        return new Date(year, +m[2] - 1, +m[1]);
      }
      const t = Date.parse(v);   // ej. "Sat Jul 31 2027 00:00:00 GMT-0600" (backend anterior)
      if (isNaN(t)) return null;
      const d = new Date(t);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    // Devuelve { status: 'expired' | 'soon' | 'ok', days, label, dateText } o null.
    function getExpiryInfo(doc) {
      let date = parseExpiryDate(doc.vence);
      if (!date || isNaN(date)) return null;
      let extension = null;
      const docKey = normalizeText(doc.nombre);
      for (const ext of EXPIRY_EXTENSIONS) {
        if (ext.documentos && ext.documentos.length &&
            !ext.documentos.some(d => docKey.includes(normalizeText(d)))) continue;
        const orig = parseExpiryDate(ext.original);
        if (orig && orig.getTime() === date.getTime()) {
          extension = ext;
          date = parseExpiryDate(ext.extendida);
          break;
        }
      }
      const info = buildExpiryInfo(date);
      if (extension) {
        info.extended = true;
        info.motivo = extension.motivo;
        info.label += ` · ${extension.motivo}`;
      }
      return info;
    }

    function buildExpiryInfo(date) {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const days = Math.round((date - today) / 86400000);
      const dateText = date.toLocaleDateString('es-GT', { day: '2-digit', month: 'short', year: 'numeric' });
      if (days < 0) {
        return { status: 'expired', days, dateText, label: `Vencido el ${dateText}` };
      }
      if (days === 0) return { status: 'soon', days, dateText, label: 'Vence hoy' };
      if (days <= EXPIRY_WARNING_DAYS) {
        return { status: 'soon', days, dateText, label: `Vence en ${days} día${days === 1 ? '' : 's'} (${dateText})` };
      }
      return { status: 'ok', days, dateText, label: `Vigente hasta ${dateText}` };
    }

    function renderExpiryChip(info) {
      if (!info) return '';
      const icon = info.status === 'expired' ? 'bi-x-circle-fill'
                 : info.status === 'soon'    ? 'bi-exclamation-triangle-fill'
                 : 'bi-calendar-check-fill';
      return `<span class="doc-expiry ${info.status}"><i class="bi ${icon}"></i> ${escapeHtml(info.label)}</span>`;
    }

    // Aviso general arriba de los vehículos si hay documentos vencidos o por vencer.
    function renderExpiryAlert(alerts) {
      if (!alerts.length) return '';
      const expired = alerts.filter(a => a.info.status === 'expired').length;
      const soon = alerts.length - expired;
      const parts = [];
      if (expired) parts.push(`${expired} vencido${expired === 1 ? '' : 's'}`);
      if (soon) parts.push(`${soon} por vencer`);
      const list = alerts
        .sort((a, b) => a.info.days - b.info.days)
        .map(a => `<li><strong>${escapeHtml(a.placa)}</strong> · ${escapeHtml(a.nombre)}: ${escapeHtml(a.info.label)}</li>`)
        .join('');
      return `
        <div class="expiry-alert ${expired ? 'expired' : 'soon'}">
          <div class="expiry-alert-title"><i class="bi bi-bell-fill"></i> Tienes documentos que requieren atención: ${parts.join(' y ')}</div>
          <ul>${list}</ul>
        </div>`;
    }

    // ==========================================
    // MINIATURAS DE DOCUMENTOS
    // Orden de prioridad:
    //   1. Columna "urlminiatura" de la hoja (si la agregas).
    //   2. Imagen en Google Drive -> miniatura que genera Drive.
    //   3. Imagen dentro de /img-clientes/ -> versión ligera en
    //      /img-clientes/<ID>/thumbs/<nombre>.webp
    //   4. Si nada de lo anterior aplica, la imagen original (con lazy-load).
    // Si la miniatura falla, se intenta la original y luego el ícono.
    // ==========================================
    const THUMB_WIDTH = 240;

    function getDriveFileId(url) {
      if (!/drive\.google\.com|docs\.google\.com|googleusercontent\.com/.test(url)) return null;
      const m = url.match(/\/d\/([\w-]{20,})/) || url.match(/[?&]id=([\w-]{20,})/);
      return m ? m[1] : null;
    }

    // Un enlace de Drive tipo ".../file/d/<ID>/view" es una página, no una
    // imagen; se convierte a la versión de imagen (hasta 2000 px).
    function toDisplayImageUrl(url) {
      const u = String(url || '').trim();
      const id = getDriveFileId(u);
      return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w2000` : u;
    }

    function getThumbUrl(doc) {
      if (doc.thumb) return doc.thumb;
      const src = doc.img;
      if (!src) return '';
      const driveId = getDriveFileId(src);
      if (driveId) return `https://drive.google.com/thumbnail?id=${driveId}&sz=w${THUMB_WIDTH}`;
      const m = src.match(/^((?:.*\/)?img-clientes\/[^/]+\/)([^/?#]+)\.(png|jpe?g|webp)([?#].*)?$/i);
      if (m) return `${m[1]}thumbs/${m[2]}.webp`;
      return src;
    }

    // Documentos pintados actualmente; los botones guardan solo su índice
    // (data-doc) en vez de meter la URL dentro de un onclick="...".
    let renderedDocs = [];

    function renderDocThumb(doc, idx) {
      const thumb = getThumbUrl(doc);
      if (!thumb) {
        return `<div class="doc-icon-wrapper"><i class="bi ${escapeHtml(doc.icon)}"></i></div>`;
      }
      return `
        <button type="button" class="doc-thumb" data-action="view" data-doc="${idx}" title="Ver documento" aria-label="Ver ${escapeHtml(doc.nombre)}">
          <img src="${escapeHtml(thumb)}" data-full="${escapeHtml(doc.img)}" alt="" loading="lazy" decoding="async" draggable="false">
          <i class="bi ${escapeHtml(doc.icon)} doc-thumb-fallback"></i>
          <span class="doc-thumb-zoom"><i class="bi bi-arrows-fullscreen"></i></span>
        </button>`;
    }

    function renderPortal(structure, id) {
      document.body.style.display = "block";
      const selector = document.getElementById('vehicleSelector');
      const content = document.getElementById('content-area');
      
      if (!selector || !content) return;

      const previousSelection = selector.value;
      renderedDocs = [];
      const optionsHtml = ['<option value="all">MOSTRAR TODOS LOS VEHÍCULOS</option>'];
      const groupsHtml = [];
      const expiryAlerts = [];

      for (const propietario in structure) {
        const sections = [];
        for (const placa in structure[propietario]) {
          const docs = structure[propietario][placa];
          const typeInfo = getPlateTypeInfo(placa);
          const vehicleEmoji = (typeInfo && typeInfo.emoji) || DEFAULT_VEHICLE_EMOJI;
          const vehicleIcon = (typeInfo && typeInfo.icon) || DEFAULT_VEHICLE_ICON;
          optionsHtml.push(`<option value="${escapeHtml(placa)}">${vehicleEmoji} ${escapeHtml(placa)} (${escapeHtml(propietario)})</option>`);

          const typeBadgeHtml = typeInfo
            ? `<span class="plate-type-badge" title="${escapeHtml(typeInfo.desc)}">${escapeHtml(typeInfo.label)}</span>`
            : '';

          const docsHtml = docs.map(doc => {
            const idx = renderedDocs.push(doc) - 1;
            const hasImg = !!doc.img;
            const hasPdf = doc.pdf && doc.pdf !== '#';
            const hasSat = doc.sat && doc.sat !== '#';
            const expiry = getExpiryInfo(doc);
            if (expiry && expiry.status !== 'ok') expiryAlerts.push({ placa, nombre: doc.nombre, info: expiry });
            return `
              <div class="document-item">
                <div class="doc-info-block">
                  ${renderDocThumb(doc, idx)}
                  <div class="doc-texts">
                    <span class="doc-title">${escapeHtml(doc.nombre)}</span>
                    ${renderExpiryChip(expiry)}

                  </div>
                </div>
                <div class="action-group">
                    <button type="button" data-action="view" data-doc="${idx}" class="btn-action btn-action-view" ${hasImg ? '' : 'disabled'}>
                      <i class="bi bi-eye-fill"></i><span>Ver</span>
                    </button>
                    <button type="button" data-action="pdf" data-doc="${idx}" class="btn-action btn-action-pdf" ${hasPdf ? '' : 'disabled'}>
                      <i class="bi bi-download"></i><span class="lbl-long">Descargar PDF</span><span class="lbl-short">PDF</span>
                    </button>
                    <button type="button" data-action="sat" data-doc="${idx}" class="btn-action btn-action-sat" ${hasSat ? '' : 'disabled'}>
                      <i class="bi bi-shield-check"></i><span class="lbl-long">Verificar en SAT</span><span class="lbl-short">Verificar SAT</span>
                    </button>
                </div>
              </div>`;
          }).join('');

          sections.push(`
            <section id="view-${escapeHtml(placa)}" data-placa="${escapeHtml(placa)}" class="vehicle-section">
              <div class="info-header">
                <div class="vehicle-id-group">
                  <span class="vehicle-type-icon" title="${escapeHtml(typeInfo ? typeInfo.label : 'Vehículo')}">${vehicleIconHtml(vehicleIcon)}</span>
                  <div class="vehicle-id-texts">
                    <span class="owner-label">ID: ${escapeHtml(id)}</span>
                    ${typeBadgeHtml}
                  </div>
                </div>
                <div class="plate-group">
                  <div class="plate-display">${escapeHtml(placa)}</div>
                </div>
              </div>
              <div class="document-list">${docsHtml}</div>
            </section>`);
        }
        groupsHtml.push(`<div class="owner-group"><div class="owner-group-title">${escapeHtml(propietario)}</div>${sections.join('')}</div>`);
      }

      // Un solo cambio al DOM (antes se reconstruía elemento por elemento).
      selector.innerHTML = optionsHtml.join('');
      content.innerHTML = groupsHtml.length
        ? renderExpiryAlert(expiryAlerts) + groupsHtml.join('')
        : `<div style="text-align:center; padding: 50px; color: var(--text-muted);">Sin archivos activos.</div>`;

      // Si el portal se vuelve a pintar (refresco en segundo plano), se
      // conserva el vehículo que el usuario tenía seleccionado.
      if (previousSelection && [...selector.options].some(o => o.value === previousSelection)) {
        selector.value = previousSelection;
        filterVehicle();
      }
    }

    // Un único listener para todos los botones de documentos.
    document.getElementById('content-area').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      const doc = renderedDocs[parseInt(btn.dataset.doc, 10)];
      if (!doc) return;
      switch (btn.dataset.action) {
        case 'view': if (doc.img) zoom(doc.img, getThumbUrl(doc)); break;
        case 'pdf':  secureRedirect(doc.pdf); break;
        case 'sat':  secureRedirect(doc.sat); break;
      }
    });

    // Precarga la imagen completa cuando el dedo/mouse toca la miniatura,
    // así al abrirla ya viene (o casi) descargada.
    const preloadedImages = new Set();
    function preloadFull(e) {
      const btn = e.target.closest('[data-action="view"]');
      if (!btn) return;
      const doc = renderedDocs[parseInt(btn.dataset.doc, 10)];
      if (!doc || !doc.img || preloadedImages.has(doc.img)) return;
      preloadedImages.add(doc.img);
      const pre = new Image();
      pre.decoding = 'async';
      pre.src = doc.img;
    }
    document.getElementById('content-area').addEventListener('pointerover', preloadFull, { passive: true });
    document.getElementById('content-area').addEventListener('touchstart', preloadFull, { passive: true });

    // Respaldo si la miniatura no existe: intenta la imagen original y,
    // si tampoco carga, deja visible el ícono del documento.
    // (El evento "error" de <img> no burbujea, por eso se usa captura.)
    document.getElementById('content-area').addEventListener('error', function (e) {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.closest('.doc-thumb')) return;
      const full = img.dataset.full;
      if (full && img.getAttribute('src') !== full && !img.dataset.triedFull) {
        img.dataset.triedFull = '1';
        img.src = full;
      } else {
        img.closest('.doc-thumb').classList.add('no-image');
      }
    }, true);

    function filterVehicle() {
      const val = document.getElementById('vehicleSelector').value;
      const secs = document.querySelectorAll('.vehicle-section');
      const titles = document.querySelectorAll('.owner-group-title');
      if (val === 'all') {
        secs.forEach(s => s.style.display = 'block');
        titles.forEach(t => t.style.display = 'block');
      } else {
        secs.forEach(s => s.style.display = (s.dataset.placa === val) ? 'block' : 'none');
        titles.forEach(t => {
          const parent = t.parentElement;
          const hasVisible = Array.from(parent.querySelectorAll('.vehicle-section')).some(s => s.style.display === 'block');
          t.style.display = hasVisible ? 'block' : 'none';
        });
      }
    }

    // ==========================================
    // MODAL DE IMAGEN: ZOOM + PANEO + DESCARGA
    // ==========================================
    let imgScale = 1;
    let imgPanX = 0;
    let imgPanY = 0;
    const ZOOM_MIN = 1;
    const ZOOM_MAX = 4;
    const ZOOM_DOUBLE_TAP = 2.5;

    function updateImgTransform(animate) {
      const img = document.getElementById('v-modal-img');
      if (!img) return;
      img.style.transition = animate ? 'transform 0.15s cubic-bezier(0.4, 0, 0.2, 1)' : 'none';
      img.style.transform = `translate(${imgPanX}px, ${imgPanY}px) rotate(${currentRotation}deg) scale(${imgScale})`;
      img.classList.toggle('zoomed', imgScale > 1.01);
    }

    function clampPan() {
      // Evita que, al hacer zoom, la imagen se pueda arrastrar muy lejos
      // fuera de la vista. Límite generoso y simple, no pixel-perfecto.
      const img = document.getElementById('v-modal-img');
      if (!img) return;
      const maxPan = (imgScale - 1) * (img.clientWidth || 300) * 0.6 + 40;
      imgPanX = Math.max(-maxPan, Math.min(maxPan, imgPanX));
      imgPanY = Math.max(-maxPan, Math.min(maxPan, imgPanY));
    }

    let zoomRequestId = 0;
    function zoom(src, thumbSrc) {
      currentRotation = 0;
      imgScale = 1;
      imgPanX = 0;
      imgPanY = 0;
      const img = document.getElementById('v-modal-img');
      const modal = document.getElementById('v-modal');
      if (!img) return;
      const requestId = ++zoomRequestId;

      // Se muestra primero la miniatura (ya en caché) y se reemplaza por la
      // imagen completa en cuanto termina de bajar.
      if (thumbSrc && thumbSrc !== src) {
        img.src = thumbSrc;
        if (modal) modal.classList.add('loading-full');
        const full = new Image();
        full.onload = () => {
          if (requestId !== zoomRequestId) return;
          img.src = src;
          if (modal) modal.classList.remove('loading-full');
        };
        full.onerror = () => {
          if (requestId !== zoomRequestId) return;
          img.src = src;
          if (modal) modal.classList.remove('loading-full');
        };
        full.src = src;
      } else {
        img.src = src;
        if (modal) modal.classList.remove('loading-full');
      }
      img.dataset.full = src;
      updateImgTransform(false);
      if (modal) modal.style.display = 'flex';
      const hint = document.querySelector('.zoom-hint');
      if (hint) {
        hint.classList.remove('hidden');
        setTimeout(() => hint.classList.add('hidden'), 2500);
      }
    }

    function rotateImg(e) {
      e.stopPropagation();
      currentRotation += 90;
      updateImgTransform(true);
    }

    function closeModal() {
      const modal = document.getElementById('v-modal');
      if (modal) modal.style.display = 'none';
      imgScale = 1; imgPanX = 0; imgPanY = 0;
    }

    async function downloadCurrentImage(e) {
      if (e) e.stopPropagation();
      const img = document.getElementById('v-modal-img');
      const btn = document.getElementById('downloadImgBtn');
      if (!img || !img.src) return;
      const fullSrc = img.dataset.full || img.src;

      const originalHTML = btn ? btn.innerHTML : '';
      if (btn) { btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Descargando...'; btn.disabled = true; }

      // Imágenes de Google Drive: descarga directa con el nombre original.
      const driveId = getDriveFileId(fullSrc);
      if (driveId) {
        const a = document.createElement('a');
        a.href = `https://drive.google.com/uc?export=download&id=${driveId}`;
        a.target = '_blank'; a.rel = 'noopener';
        document.body.appendChild(a); a.click(); a.remove();
        if (btn) { btn.innerHTML = originalHTML; btn.disabled = false; }
        return;
      }

      const fileName = suggestFileName(fullSrc);

      try {
        // Intento 1: traer el archivo y forzar la descarga real (funciona
        // si el servidor de la imagen permite CORS).
        const resp = await fetch(fullSrc, { mode: 'cors' });
        if (!resp.ok) throw new Error('Respuesta no OK: ' + resp.status);
        const blob = await resp.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      } catch (err) {
        console.warn('Descarga directa por fetch falló (probablemente CORS), usando enlace de respaldo.', err);
        // Intento 2 (respaldo): enlace directo. Si el servidor de la imagen
        // no permite forzar la descarga, el navegador puede abrirla en una
        // pestaña nueva en lugar de descargarla; sigue siendo mejor que nada.
        const a = document.createElement('a');
        a.href = fullSrc;
        a.download = fileName;
        a.target = '_blank';
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } finally {
        if (btn) { btn.innerHTML = originalHTML; btn.disabled = false; }
      }
    }

    function suggestFileName(url) {
      try {
        const clean = url.split('?')[0];
        const parts = clean.split('/');
        let name = decodeURIComponent(parts[parts.length - 1] || 'documento');
        if (!/\.[a-zA-Z0-9]{2,4}$/.test(name)) name += '.jpg';
        return name;
      } catch (e) {
        return 'documento.jpg';
      }
    }

    // ---- Gestos: pellizco (pinch), rueda del mouse y doble toque ----
    (function initImageZoomGestures() {
      const img = document.getElementById('v-modal-img');
      if (!img) return;

      let pinchStartDist = 0;
      let pinchStartScale = 1;
      let isPanning = false;
      let panStartX = 0, panStartY = 0;
      let panOriginX = 0, panOriginY = 0;
      let lastTapTime = 0;

      function dist(t1, t2) {
        return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      }

      function toggleDoubleTapZoom() {
        if (imgScale > 1.01) {
          imgScale = 1; imgPanX = 0; imgPanY = 0;
        } else {
          imgScale = ZOOM_DOUBLE_TAP;
        }
        updateImgTransform(true);
      }

      img.addEventListener('dblclick', function (e) {
        e.stopPropagation();
        toggleDoubleTapZoom();
      });

      img.addEventListener('touchstart', function (e) {
        e.stopPropagation();
        if (e.touches.length === 2) {
          pinchStartDist = dist(e.touches[0], e.touches[1]);
          pinchStartScale = imgScale;
          isPanning = false;
        } else if (e.touches.length === 1) {
          const now = Date.now();
          if (now - lastTapTime < 300) {
            toggleDoubleTapZoom();
          }
          lastTapTime = now;

          if (imgScale > 1.01) {
            isPanning = true;
            panStartX = e.touches[0].clientX;
            panStartY = e.touches[0].clientY;
            panOriginX = imgPanX;
            panOriginY = imgPanY;
          }
        }
      }, { passive: true });

      img.addEventListener('touchmove', function (e) {
        e.stopPropagation();
        if (e.touches.length === 2) {
          e.preventDefault();
          const newDist = dist(e.touches[0], e.touches[1]);
          if (pinchStartDist > 0) {
            const ratio = newDist / pinchStartDist;
            imgScale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, pinchStartScale * ratio));
            if (imgScale <= 1.01) { imgPanX = 0; imgPanY = 0; }
            updateImgTransform(false);
          }
        } else if (e.touches.length === 1 && isPanning) {
          e.preventDefault();
          imgPanX = panOriginX + (e.touches[0].clientX - panStartX);
          imgPanY = panOriginY + (e.touches[0].clientY - panStartY);
          clampPan();
          updateImgTransform(false);
        }
      }, { passive: false });

      img.addEventListener('touchend', function (e) {
        e.stopPropagation();
        isPanning = false;
        pinchStartDist = 0;
      }, { passive: true });

      // Rueda del mouse en escritorio: zoom con Ctrl o simplemente al pasar
      // la rueda sobre la imagen, para no interferir con el scroll de la página.
      img.addEventListener('wheel', function (e) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? 0.2 : -0.2;
        imgScale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, imgScale + delta));
        if (imgScale <= 1.01) { imgPanX = 0; imgPanY = 0; }
        clampPan();
        updateImgTransform(false);
      }, { passive: false });

      // Arrastrar con mouse cuando está ampliada (desktop)
      img.addEventListener('mousedown', function (e) {
        if (imgScale <= 1.01) return;
        e.preventDefault();
        e.stopPropagation();
        isPanning = true;
        img.classList.add('panning');
        panStartX = e.clientX;
        panStartY = e.clientY;
        panOriginX = imgPanX;
        panOriginY = imgPanY;
      });

      window.addEventListener('mousemove', function (e) {
        if (!isPanning || imgScale <= 1.01) return;
        imgPanX = panOriginX + (e.clientX - panStartX);
        imgPanY = panOriginY + (e.clientY - panStartY);
        clampPan();
        updateImgTransform(false);
      });

      window.addEventListener('mouseup', function () {
        isPanning = false;
        img.classList.remove('panning');
      });
    })();


    // ==========================================
    // CAPA DE SEGURIDAD INTEGRAL Y MENÚS
    // ==========================================

    // Bloqueo dinámico del menú contextual (Clic derecho selectivo)
    window.addEventListener('contextmenu', function (e) {
      // Si el clic derecho proviene de la imagen de previsualización (Modal), se permite.
      if (e.target && e.target.id === 'v-modal-img') {
        return true; 
      }
      // En cualquier otra parte de la aplicación, se bloquea por completo.
      e.preventDefault();
      return false;
    }, false);

    // Bloqueo de atajos de teclado e inspección de código
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeHeaderMenu();
        const modal = document.getElementById('v-modal');
        if (modal && modal.style.display === 'flex') { closeModal(); return; }
        ['uploadPanel', 'newsPanel', 'changePasswordPanel'].forEach(pid => {
          const panel = document.getElementById(pid);
          if (panel && panel.style.display === 'flex') panel.style.display = 'none';
        });
      }
      // Bloquear F12
      if (e.key === 'F12' || e.keyCode === 123) {
        e.preventDefault();
        return false;
      }
      // Bloquear Ctrl+Shift+I (Inspeccionar)
      if (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.keyCode === 73)) {
        e.preventDefault();
        return false;
      }
      // Bloquear Ctrl+Shift+J (Consola)
      if (e.ctrlKey && e.shiftKey && (e.key === 'J' || e.keyCode === 74)) {
        e.preventDefault();
        return false;
      }
      // Bloquear Ctrl+U (Ver código fuente)
      if (e.ctrlKey && (e.key === 'u' || e.key === 'U' || e.keyCode === 85)) {
        e.preventDefault();
        return false;
      }
      // Bloquear Ctrl+S (Guardar página localmente)
      if (e.ctrlKey && (e.key === 's' || e.key === 'S' || e.keyCode === 83)) {
        e.preventDefault();
        return false;
      }
    }, false);

    // ==========================================
    // PANEL DE SUBIDA DE DOCUMENTOS DEL CLIENTE
    // ==========================================

    function toggleUploadPanel() {
      const panel = document.getElementById('uploadPanel');
      if (!panel) return;
      const isOpen = panel.style.display === 'flex';
      if (isOpen) {
        panel.style.display = 'none';
      } else {
        populateUploadPlacaSelect();
        panel.style.display = 'flex';
      }
    }

    function populateUploadPlacaSelect() {
      const sel = document.getElementById('uploadPlacaSelect');
      if (!sel) return;
      sel.innerHTML = '<option value="">Selecciona tu vehículo</option>';

      for (const propietario in globalStructure) {
        for (const placa in globalStructure[propietario]) {
          const opt = document.createElement('option');
          opt.value = placa;
          const t = getPlateTypeInfo(placa);
          opt.textContent = `${(t && t.emoji) || DEFAULT_VEHICLE_EMOJI} ${placa}`;
          sel.appendChild(opt);
        }
      }
    }

    function fileToBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          // El resultado viene como "data:tipo/mime;base64,XXXXX" — solo nos interesa la parte después de la coma
          const result = reader.result;
          const base64 = result.split(',')[1];
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

    async function submitUpload() {
      const placaSelect = document.getElementById('uploadPlacaSelect');
      const tipoDocSelect = document.getElementById('uploadTipoDoc');
      const fileInput = document.getElementById('uploadFileInput');
      const statusDiv = document.getElementById('uploadStatus');
      const submitBtn = document.querySelector('.btn-upload-submit');

      const placa = placaSelect ? placaSelect.value : "";
      const tipoDoc = tipoDocSelect ? tipoDocSelect.value : "";
      const file = fileInput && fileInput.files.length > 0 ? fileInput.files[0] : null;

      statusDiv.className = 'upload-status';

      if (!placa) {
        statusDiv.textContent = "Por favor selecciona tu vehículo.";
        statusDiv.className = 'upload-status err';
        return;
      }
      if (!file) {
        statusDiv.textContent = "Por favor selecciona un archivo (foto o PDF).";
        statusDiv.className = 'upload-status err';
        return;
      }

      // Límite razonable de tamaño (10MB) para evitar fallos de envío
      const maxSizeBytes = 10 * 1024 * 1024;
      if (file.size > maxSizeBytes) {
        statusDiv.textContent = "El archivo es muy grande. El límite es 10MB.";
        statusDiv.className = 'upload-status err';
        return;
      }

      if (submitBtn) { submitBtn.disabled = true; }
      statusDiv.textContent = "Subiendo documento, espera un momento...";
      statusDiv.className = 'upload-status loading';

      try {
        const base64Data = await fileToBase64(file);

        const payload = {
          clienteId: globalIdURL,
          tipoDoc: tipoDoc,
          placa: placa,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          base64Data: base64Data
        };

        const resp = await fetch(UPLOAD_DOCS_URL, {
          method: "POST",
          body: JSON.stringify(payload)
        });
        const data = await resp.json();

        if (data.success) {
          statusDiv.textContent = "¡Documento enviado! Lo revisaremos pronto.";
          statusDiv.className = 'upload-status ok';
          if (fileInput) fileInput.value = "";
          setTimeout(() => { toggleUploadPanel(); }, 2000);
        } else {
          statusDiv.textContent = "Hubo un problema al subir el documento. Intenta de nuevo.";
          statusDiv.className = 'upload-status err';
        }
      } catch (err) {
        console.error(err);
        statusDiv.textContent = "Error de conexión. Revisa tu internet e intenta de nuevo.";
        statusDiv.className = 'upload-status err';
      }

      if (submitBtn) { submitBtn.disabled = false; }
    }

    // ==========================================
    // PANEL DE NOVEDADES DEL SISTEMA
    // ==========================================

    function renderNews() {
      const list = document.getElementById('newsList');
      if (!list) return;

      if (!SYSTEM_NEWS || SYSTEM_NEWS.length === 0) {
        list.innerHTML = `<div class="news-empty">Aún no hay novedades publicadas.</div>`;
        return;
      }

      const sorted = [...SYSTEM_NEWS].sort((a, b) => new Date(b.date) - new Date(a.date));
      list.innerHTML = sorted.map(item => `
        <div class="news-item">
          <div class="news-item-header">
            <span class="news-title"><i class="bi ${escapeHtml(item.icon || 'bi-stars')}"></i> ${escapeHtml(item.title)}</span>
            <span class="news-date">${formatNewsDate(item.date)}</span>
          </div>
          ${item.version ? `<span class="news-version">${escapeHtml(item.version)}</span>` : ''}
          <div class="news-desc">${escapeHtml(item.desc)}</div>
        </div>`).join('');
    }

    function formatNewsDate(isoDate) {
      try {
        const d = new Date(isoDate + 'T00:00:00');
        return d.toLocaleDateString('es-GT', { day: '2-digit', month: 'short', year: 'numeric' });
      } catch (e) {
        return isoDate;
      }
    }

    function toggleNewsPanel() {
      const panel = document.getElementById('newsPanel');
      if (!panel) return;
      const isOpen = panel.style.display === 'flex';
      if (isOpen) {
        panel.style.display = 'none';
      } else {
        renderNews();
        panel.style.display = 'flex';
        markNewsAsSeen();
      }
    }

    function getLatestNewsDate() {
      if (!SYSTEM_NEWS || SYSTEM_NEWS.length === 0) return null;
      return SYSTEM_NEWS.reduce((latest, item) => (item.date > latest ? item.date : latest), SYSTEM_NEWS[0].date);
    }

    function checkUnseenNews() {
      const badge = document.getElementById('newsBadge');
      if (!badge) return;
      const latest = getLatestNewsDate();
      if (!latest) { badge.style.display = 'none'; return; }
      const lastSeen = localStorage.getItem('lastSeenNewsDate');
      const unseen = !lastSeen || lastSeen < latest;
      badge.style.display = unseen ? 'block' : 'none';
      const pill = document.getElementById('newsBadgeMenu');
      if (pill) pill.style.display = unseen ? 'inline-block' : 'none';
    }

    function markNewsAsSeen() {
      const latest = getLatestNewsDate();
      if (latest) localStorage.setItem('lastSeenNewsDate', latest);
      const badge = document.getElementById('newsBadge');
      if (badge) badge.style.display = 'none';
      const pill = document.getElementById('newsBadgeMenu');
      if (pill) pill.style.display = 'none';
    }

    // ==========================================
    // MENÚ DEL ENCABEZADO (Manual, Novedades, Contraseña, Salir)
    // ==========================================
    function toggleHeaderMenu(e) {
      if (e) e.stopPropagation();
      const panel = document.getElementById('headerMenu');
      const btn = document.getElementById('menuToggle');
      if (!panel) return;
      const open = !panel.classList.contains('open');
      panel.classList.toggle('open', open);
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    function closeHeaderMenu() {
      const panel = document.getElementById('headerMenu');
      const btn = document.getElementById('menuToggle');
      if (panel) panel.classList.remove('open');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.header-menu')) closeHeaderMenu();
    });

    // ==========================================
    // PANEL DE CAMBIO DE CONTRASEÑA
    // ==========================================

    function toggleChangePasswordPanel() {
      const panel = document.getElementById('changePasswordPanel');
      if (!panel) return;
      const isOpen = panel.style.display === 'flex';
      if (isOpen) {
        panel.style.display = 'none';
      } else {
        ['currentPasswordInput', 'newPasswordInput', 'confirmPasswordInput'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.value = '';
        });
        const statusDiv = document.getElementById('changePasswordStatus');
        if (statusDiv) { statusDiv.textContent = ''; statusDiv.className = 'upload-status'; }
        panel.style.display = 'flex';
      }
    }

    async function submitPasswordChange() {
      const currentInput = document.getElementById('currentPasswordInput');
      const newInput = document.getElementById('newPasswordInput');
      const confirmInput = document.getElementById('confirmPasswordInput');
      const statusDiv = document.getElementById('changePasswordStatus');
      const submitBtn = document.querySelector('#changePasswordPanel .btn-upload-submit');

      const currentPassword = currentInput ? currentInput.value : '';
      const newPassword = newInput ? newInput.value : '';
      const confirmPassword = confirmInput ? confirmInput.value : '';

      statusDiv.className = 'upload-status';

      if (!currentPassword) {
        statusDiv.textContent = "Ingresa tu contraseña actual.";
        statusDiv.className = 'upload-status err';
        return;
      }
      // La contraseña actual ya NO se valida aquí en el navegador: el
      // cliente nunca tiene una copia local de ella (por eso el token de
      // sesión, no la contraseña, es lo que se guarda). La valida el
      // servidor y responde con el mensaje de error si no coincide.
      if (newPassword.length < 4 || newPassword.length > 16) {
        statusDiv.textContent = "La nueva contraseña debe tener entre 4 y 16 caracteres.";
        statusDiv.className = 'upload-status err';
        return;
      }
      if (newPassword !== confirmPassword) {
        statusDiv.textContent = "Las contraseñas nuevas no coinciden.";
        statusDiv.className = 'upload-status err';
        return;
      }
      if (newPassword === currentPassword) {
        statusDiv.textContent = "La nueva contraseña debe ser distinta a la actual.";
        statusDiv.className = 'upload-status err';
        return;
      }

      if (submitBtn) { submitBtn.disabled = true; }
      statusDiv.textContent = "Actualizando tu contraseña...";
      statusDiv.className = 'upload-status loading';

      try {
        const resp = await fetchWithTimeout(SECURE_BACKEND_URL, {
          method: "POST",
          body: JSON.stringify({
            action: "changePassword",
            clienteId: globalIdURL,
            currentPassword: currentPassword,
            newPassword: newPassword
          })
        });
        const data = await resp.json();

        if (data.success) {
          statusDiv.textContent = "¡Contraseña actualizada! Vuelve a ingresar la próxima vez con tu nueva contraseña.";
          statusDiv.className = 'upload-status ok';
          setTimeout(() => { toggleChangePasswordPanel(); }, 2500);
        } else {
          statusDiv.textContent = data.message || "No se pudo actualizar la contraseña. Intenta de nuevo.";
          statusDiv.className = 'upload-status err';
        }
      } catch (err) {
        console.error(err);
        statusDiv.textContent = "Error de conexión. Revisa tu internet e intenta de nuevo.";
        statusDiv.className = 'upload-status err';
      }

      if (submitBtn) { submitBtn.disabled = false; }
    }

    init();
const div2 = document.getElementById('informacion2');
const audioPlayer = document.getElementById('audioPlayer');
const imgRadio = document.getElementById('imgEst');
const nomEst = document.getElementById('nomEst');
const estadoRadio = document.getElementById('estadoRadio');

const API_URL = 'https://script.google.com/macros/s/AKfycbzcFLaYL2ZccIQbv0hYI2pczL5MxHHB9dT3yiJlJdiW9YB5hluqYGdhSUhkDXb_8SXgHQ/exec';
const CACHE_KEY = 'radios_peruanas_cache_v1';

let radioActual = null;
let hls = null; // <--- NUEVO: guarda el reproductor HLS para enlaces .m3u8
let intentosReconexion = 0;
let temporizadorReconexion = null;
const MAX_INTENTOS = 5;

// 1. Iniciar cargando caché local si existe, y actualizar en segundo plano
function iniciarApp() {
    const cache = localStorage.getItem(CACHE_KEY);
    if (cache) {
        try {
            const radiosGuardadas = JSON.parse(cache);
            renderizarRadios(radiosGuardadas);
        } catch (e) {
            localStorage.removeItem(CACHE_KEY);
        }
    }

    fetch(API_URL)
        .then(resp => {
            if (!resp.ok) throw new Error('Error al conectar con la base de datos');
            return resp.json();
        })
        .then(data => {
            if (data && Array.isArray(data.data)) {
                const nuevoJson = JSON.stringify(data.data);
                if (nuevoJson !== cache) {
                    localStorage.setItem(CACHE_KEY, nuevoJson);
                    renderizarRadios(data.data);
                }
            }
        })
        .catch(error => {
            console.error('Error cargando radios:', error);
            if (!cache) {
                div2.innerHTML = '<p class="text-center text-warning">No se pudo cargar la lista de radios. Recarga la página.</p>';
            }
        });
}

// 2. Renderizar todas las tarjetas de un solo golpe
function renderizarRadios(radios) {
    div2.innerHTML = '';
    const fragment = document.createDocumentFragment();

    radios.forEach(radio => {
        const card = document.createElement('div');
        card.className = 'card bg-success text-white m-1 p-0 radio-card';

        const img = document.createElement('img');
        img.src = radio.LOGO;
        img.alt = radio.ESTACION;
        img.className = 'card-img-top';
        img.loading = 'lazy';
        img.decoding = 'async';

        const body = document.createElement('div');
        body.className = 'card-body p-2 text-center';

        const h5 = document.createElement('h5');
        h5.className = 'card-title fw-bold fs-6 mb-2';
        h5.textContent = radio.ESTACION;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary btn-sm w-100';
        btn.textContent = 'Escuchar';

        card.addEventListener('click', () => reproducirRadio(radio));

        body.appendChild(h5);
        body.appendChild(btn);
        card.appendChild(img);
        card.appendChild(body);
        fragment.appendChild(card);
    });

    div2.appendChild(fragment);
}

// 3. Seleccionar radio y actualizar vista
function reproducirRadio(radio) {
    clearTimeout(temporizadorReconexion);
    intentosReconexion = 0;
    radioActual = radio;

    imgRadio.src = radio.LOGO;
    imgRadio.classList.remove('d-none');
    nomEst.textContent = radio.ESTACION;
    actualizarEstado('Conectando...', 'text-warning');

    window.scrollTo({ top: 0, behavior: 'smooth' });

    cargarStream(radio.ENLACE);
    actualizarMediaSession(radio);
}

// 4. Cargar el audio (MP3, AAC, Icecast y .m3u8) <--- NUEVO BLOQUE ACTUALIZADO
function cargarStream(url) {
    // Si antes sonaba una radio .m3u8, la destruye para no mezclar audios
    if (hls) {
        hls.destroy();
        hls = null;
    }

    audioPlayer.pause();

    // Si el enlace es .m3u8 (como Radio Ovación) usa hls.js en PC/Android
    if (url.includes('.m3u8') && typeof Hls !== 'undefined' && Hls.isSupported()) {
        hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true
        });
        hls.loadSource(url);
        hls.attachMedia(audioPlayer);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
            audioPlayer.play().catch(() => {
                actualizarEstado('Presiona Play para iniciar', 'text-info');
            });
        });
        hls.on(Hls.Events.ERROR, (event, data) => {
            if (data.fatal) intentarReconectar();
        });
        return;
    }

    // Reproducción normal para el resto de radios (y .m3u8 nativo en iPhone/Safari)
    audioPlayer.src = url;
    audioPlayer.load();

    const promesaPlay = audioPlayer.play();
    if (promesaPlay !== undefined) {
        promesaPlay.catch(err => {
            console.warn('Reproducción bloqueada o interrumpida:', err);
            actualizarEstado('Presiona Play para iniciar', 'text-info');
        });
    }
}

// 5. Sistema automático anticortes
function intentarReconectar() {
    if (!radioActual || audioPlayer.paused) return;

    if (intentosReconexion >= MAX_INTENTOS) {
        actualizarEstado('Señal caída. Toca la radio para reintentar.', 'text-danger');
        return;
    }

    intentosReconexion++;
    actualizarEstado(`Reconectando (${intentosReconexion}/${MAX_INTENTOS})...`, 'text-warning');

    clearTimeout(temporizadorReconexion);
    temporizadorReconexion = setTimeout(() => {
        const separador = radioActual.ENLACE.includes('?') ? '&' : '?';
        const urlFresca = `${radioActual.ENLACE}${separador}t=${Date.now()}`;
        cargarStream(urlFresca);
    }, 2500);
}

audioPlayer.addEventListener('playing', () => {
    intentosReconexion = 0;
    clearTimeout(temporizadorReconexion);
    actualizarEstado('● En vivo', 'text-success fw-bold');
});

audioPlayer.addEventListener('waiting', () => {
    actualizarEstado('Cargando señal...', 'text-warning');
});

audioPlayer.addEventListener('pause', () => {
    clearTimeout(temporizadorReconexion);
    actualizarEstado('En pausa', 'text-muted');
});

audioPlayer.addEventListener('stalled', intentarReconectar);
audioPlayer.addEventListener('error', intentarReconectar);
audioPlayer.addEventListener('ended', intentarReconectar);

window.addEventListener('online', () => {
    if (radioActual && !audioPlayer.paused) {
        intentosReconexion = 0;
        intentarReconectar();
    }
});

function actualizarEstado(texto, claseColor) {
    estadoRadio.textContent = texto;
    estadoRadio.className = `d-block mb-3 ${claseColor}`;
}

// 6. Controles en pantalla de bloqueo para móviles
function actualizarMediaSession(radio) {
    if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
            title: radio.ESTACION,
            artist: 'Radios Peruanas En Vivo',
            artwork: [{ src: radio.LOGO, sizes: '512x512', type: 'image/png' }]
        });

        navigator.mediaSession.setActionHandler('play', () => audioPlayer.play());
        navigator.mediaSession.setActionHandler('pause', () => audioPlayer.pause());
    }
}

iniciarApp();
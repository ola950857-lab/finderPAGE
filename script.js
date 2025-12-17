document.addEventListener('DOMContentLoaded', () => {
    const searchBtn = document.getElementById('searchBtn');
    const cfxCodeInput = document.getElementById('cfxCodeInput');
    const resultsArea = document.getElementById('resultsArea');
    const loader = document.getElementById('loader');

    // UI Elements
    const serverNameEl = document.getElementById('serverName');
    const playerCountEl = document.getElementById('playerCount');
    const gameTypeEl = document.getElementById('gameType');
    const mapNameEl = document.getElementById('mapName');
    const clientVersionEl = document.getElementById('clientVersion');
    const oneSyncEl = document.getElementById('oneSync');
    const localeEl = document.getElementById('locale');

    const ownerNameEl = document.getElementById('ownerName');
    const playerListEl = document.getElementById('playerList');
    const resourceListEl = document.getElementById('resourceList');
    const resourceCountEl = document.getElementById('resourceCount');
    const playerSearchInput = document.getElementById('playerSearch');
    const connectBtn = document.getElementById('connectBtn');
    const scanPortsBtn = document.getElementById('scanPortsBtn');
    const portsResultEl = document.getElementById('portsResult');

    // Common Ports Map
    const PORT_DESCRIPTIONS = {
        30120: "FiveM Server (Default)",
        30110: "FiveM Server (Alt)",
        40120: "txAdmin / FiveM Server",
        80: "HTTP (Web)",
        443: "HTTPS (Web Seguro)",
        8080: "HTTP Proxy / Web Panel",
        3306: "MySQL/MariaDB",
        22: "SSH (Secure Shell)",
        // ... (Keep existing simple list or extend if needed, keeping it concise here for stability)
        21: "FTP",
        3389: "RDP"
    };

    let currentServerIP = "";
    let allPlayers = [];

    searchBtn.addEventListener('click', () => {
        const code = cfxCodeInput.value.trim();
        if (code) {
            fetchServerData(code);
        }
    });

    cfxCodeInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            searchBtn.click();
        }
    });

    playerSearchInput.addEventListener('input', (e) => {
        const term = e.target.value.toLowerCase();
        const filtered = allPlayers.filter(p =>
            p.name.toLowerCase().includes(term) ||
            String(p.id).includes(term)
        );
        renderPlayers(filtered);
    });

    async function fetchServerData(inputCode) {
        // Clean input
        let code = inputCode.trim();
        const urlMatch = code.match(/cfx\.re\/join\/([a-zA-Z0-9]+)/i);
        if (urlMatch) {
            code = urlMatch[1];
        } else if (code.includes('/')) {
            const parts = code.split('/');
            code = parts[parts.length - 1];
        }

        // Show loader
        loader.classList.remove('hidden');
        resultsArea.classList.add('results-hidden');
        resultsArea.style.display = 'none'; // Force hide

        // Reset state
        allPlayers = [];
        playerListEl.innerHTML = '';
        resourceListEl.innerHTML = '';
        portsResultEl.innerHTML = ''; // Clear previous ports

        // Artificial delay for better UX (Loading sensation)
        await new Promise(resolve => setTimeout(resolve, 1500));

        try {
            // Updated Proxy Strategy
            const targetUrl = `https://servers-frontend.fivem.net/api/servers/single/${code}`;
            // Added more robust proxies and changed order
            const proxies = [
                `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
                `https://thingproxy.freeboard.io/fetch/${targetUrl}`,
                `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}&timestamp=${new Date().getTime()}`,
                `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`
            ];

            let response;
            let lastError;

            // Try proxies in order
            for (const proxyUrl of proxies) {
                try {
                    const controller = new AbortController();
                    const id = setTimeout(() => controller.abort(), 10000); // 10s timeout

                    response = await fetch(proxyUrl, { signal: controller.signal });
                    clearTimeout(id);

                    if (response.ok) break;
                } catch (e) {
                    lastError = e;
                    console.warn("Proxy failed, trying next...", proxyUrl);
                }
            }

            if (!response || !response.ok) {
                console.error("All proxies failed", lastError);
                const errorMsg = lastError ? lastError.message : "Desconocido";
                alert(`Error: No se pudo conectar a la API de FiveM. \nDetalle: ${errorMsg}\n\nEs posible que los proxies estén saturados o que el código del servidor no exista. Intenta de nuevo en unos segundos.`);
                throw new Error("All proxies failed");
            }

            const responseText = await response.text();
            let json;

            try {
                json = JSON.parse(responseText);
            } catch (e) {
                console.error("JSON Parse Error", e);
                if (responseText.includes("Cloudflare") || responseText.includes("403 Forbidden")) {
                    alert("Error: La solicitud fue bloqueada por el sistema de protección (Cloudflare/WAF). Intenta más tarde o usa otro código.");
                } else {
                    alert("Error de Análisis: La respuesta del servidor no es válida.");
                }
                loader.classList.add('hidden');
                return;
            }

            if (!json || !json.Data) {
                alert("No se encontraron datos para este servidor o el código es inválido.");
                loader.classList.add('hidden');
                return;
            }

            const data = json.Data;

            // 1. Hostname
            serverNameEl.innerHTML = formatColors(data.hostname || "Servidor sin nombre");

            // 2. Counts
            playerCountEl.innerHTML = `<i class="fa-solid fa-users"></i> ${data.clients}/${data.sv_maxclients}`;
            gameTypeEl.innerHTML = `<i class="fa-solid fa-gamepad"></i> ${data.gametype || 'Desconocido'}`;

            // 3. Details
            mapNameEl.textContent = data.mapname || 'Desconocido';
            clientVersionEl.textContent = data.server || 'Desconocido';

            const vars = data.vars || {};
            oneSyncEl.textContent = vars.onesync_enabled === 'true' ? 'Activado' : 'Desactivado';
            localeEl.textContent = vars.locale || 'Desconocido';

            // 5. Owner
            const ownerKey = Object.keys(vars).find(k => k.toLowerCase().includes('owner') || k.toLowerCase().includes('fundador') || k.toLowerCase().includes('admin'));
            ownerNameEl.textContent = ownerKey ? `${vars[ownerKey]}` : 'No especificado';

            // 6. Connect Endpoint / IP
            const endpoints = data.connectEndPoints || [];
            const endPointValEl = document.getElementById('endPointVal');
            const playersJsonLinkEl = document.getElementById('playersJsonLink');
            const playersJsonProxyLinkEl = document.getElementById('playersJsonProxyLink');

            let displayIP = code;
            let realIpFound = null;

            if (endpoints.length > 0) displayIP = endpoints[0];

            // 6.2 Passive Leak Detection
            const ipRegex = /\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/g;

            for (const key in vars) {
                const val = String(vars[key]);
                const matches = val.match(ipRegex);
                if (matches) {
                    matches.forEach(ip => {
                        if (!ip.startsWith('127.') && !ip.startsWith('192.168.') && !ip.startsWith('10.') && ip !== '0.0.0.0') {
                            if (displayIP !== ip) realIpFound = ip;
                        }
                    });
                }
            }

            // 6.3 DNS Resolution
            let resolvedDNS = null;
            if (displayIP && /[a-zA-Z]/.test(displayIP) && !displayIP.includes("connect")) {
                try {
                    let hostname = displayIP.split(':')[0];
                    const dohUrl = `https://dns.google/resolve?name=${hostname}&type=A`;
                    const dnsRes = await fetch(dohUrl);
                    if (dnsRes.ok) {
                        const dnsJson = await dnsRes.json();
                        if (dnsJson.Answer && dnsJson.Answer.length > 0) {
                            resolvedDNS = dnsJson.Answer[0].data;
                        }
                    }
                } catch (e) { console.error(e); }
            }

            if (realIpFound) {
                currentServerIP = realIpFound;
                const info = `<span style="color:#ef4444"><i class="fa-solid fa-unlock"></i> Leak Detectado: ${realIpFound}</span>`;
                connectBtn.innerHTML = `<i class="fa-solid fa-bolt"></i> Copiar IP Leak`;
                connectBtn.onclick = () => copyToClipboard(realIpFound);
                endPointValEl.innerHTML = `${displayIP} <br><small>${info}</small>`;
                if (resolvedDNS && resolvedDNS !== realIpFound) {
                    endPointValEl.innerHTML += `<br><small style="color:#22c55e"><i class="fa-solid fa-globe"></i> DNS: ${resolvedDNS}</small>`;
                }
            } else if (resolvedDNS) {
                currentServerIP = resolvedDNS;
                connectBtn.innerHTML = `<i class="fa-solid fa-link"></i> Copiar IP DNS`;
                connectBtn.onclick = () => copyToClipboard(resolvedDNS);
                endPointValEl.innerHTML = `${displayIP} <br><small style="color:#22c55e"><i class="fa-solid fa-globe"></i> DNS Resol: ${resolvedDNS}</small>`;
            } else if (endpoints.length > 0) {
                currentServerIP = endpoints[0];
                connectBtn.innerHTML = `<i class="fa-solid fa-link"></i> Copiar IP`;
                connectBtn.onclick = () => copyToClipboard(currentServerIP);
                endPointValEl.textContent = currentServerIP;
            } else {
                currentServerIP = code;
                connectBtn.innerHTML = `<i class="fa-solid fa-link"></i> Copiar Código`;
                connectBtn.onclick = () => copyToClipboard(`connect ${code}`);
                endPointValEl.textContent = code;
            }

            // Players.json link
            let playersLinkTarget = currentServerIP;
            let playersUrl = "#";
            if (playersLinkTarget && playersLinkTarget !== code && !playersLinkTarget.includes("connect")) {
                playersUrl = playersLinkTarget.startsWith("http") ? `${playersLinkTarget.replace(/\/$/, '')}/players.json` : `http://${playersLinkTarget}/players.json`;

                // Direct Link
                playersJsonLinkEl.href = playersUrl;
                playersJsonLinkEl.style.pointerEvents = "auto";
                playersJsonLinkEl.style.color = "var(--primary)";

                // Proxy Link
                // Using corproxy to bypass potential browser blocks or simple geo-blocks
                playersJsonProxyLinkEl.href = `https://corsproxy.io/?${encodeURIComponent(playersUrl)}`;
                playersJsonProxyLinkEl.style.pointerEvents = "auto";
                playersJsonProxyLinkEl.style.color = "var(--primary)";
            } else {
                playersJsonLinkEl.href = "#";
                playersJsonLinkEl.style.pointerEvents = "none";
                playersJsonLinkEl.style.color = "var(--text-muted)";

                playersJsonProxyLinkEl.href = "#";
                playersJsonProxyLinkEl.style.pointerEvents = "none";
                playersJsonProxyLinkEl.style.color = "var(--text-muted)";
            }

            // 7. Players
            allPlayers = data.players || [];
            allPlayers.sort((a, b) => parseInt(a.id) - parseInt(b.id)); // Sort by ID
            renderPlayers(allPlayers);

            // 8. Resources
            const resources = data.resources || [];
            renderResources(resources);

            resultsArea.classList.remove('results-hidden');
            resultsArea.style.display = 'flex'; // Force show as flex (for accordion container)
            resultsArea.style.flexDirection = 'column'; // Ensure column direction

        } catch (error) {
            console.error(error);
            alert("Hubo un error al obtener la información. Es posible que el proxy esté saturado o el código sea incorrecto.");
        } finally {
            loader.classList.add('hidden');
        }
    }

    function formatColors(str) {
        if (!str) return '';
        let html = '';
        let parts = str.split('^');
        parts.forEach((part, index) => {
            if (index === 0) { html += part; return; }
            if (part.length === 0) return;
            let colorCode = part.charAt(0);
            let text = part.substring(1);
            if (/[0-9]/.test(colorCode)) {
                html += `<span class="color-${colorCode}">${text}</span>`;
            } else {
                html += `^${part}`;
            }
        });
        return html;
    }

    function renderPlayers(players) {
        playerListEl.innerHTML = '';
        if (players.length === 0) {
            playerListEl.innerHTML = '<div style="padding:1rem; text-align:center; color:var(--text-muted)">No hay jugadores visibles o conectados.</div>';
            return;
        }

        players.forEach(p => {
            const identifiers = p.identifiers || [];
            let discordId = "";
            let licenseId = "";
            identifiers.forEach(id => {
                if (id.startsWith("discord:")) discordId = id;
                else if (id.startsWith("license:")) licenseId = id;
            });

            const div = document.createElement('div');
            div.className = 'player-item';

            let idsHtml = '';
            if (discordId) idsHtml += `<div class="player-sub-id"><i class="fa-brands fa-discord"></i> ${discordId}</div>`;
            if (licenseId) idsHtml += `<div class="player-sub-id"><i class="fa-solid fa-id-card"></i> ${licenseId}</div>`;

            div.innerHTML = `
                <div class="player-info-container">
                    <div class="player-main">
                        <span class="player-id">${p.id}</span>
                        <span class="player-name">${formatColors(p.name)}</span>
                    </div>
                    ${idsHtml}
                </div>
                <span class="player-ping">${p.ping}ms</span>
            `;
            playerListEl.appendChild(div);
        });
    }

    function renderResources(resources) {
        resourceListEl.innerHTML = '';
        resourceCountEl.textContent = resources.length;
        if (resources.length === 0) {
            resourceListEl.innerHTML = '<span style="color:var(--text-muted)">No listados</span>';
            return;
        }
        resources.forEach(r => {
            const span = document.createElement('span');
            span.className = 'resource-item';
            span.textContent = r;
            resourceListEl.appendChild(span);
        });
    }

    function copyToClipboard(text) {
        navigator.clipboard.writeText(text).then(() => {
            const original = connectBtn.innerHTML;
            connectBtn.innerHTML = `<i class="fa-solid fa-check"></i> Copiado!`;
            setTimeout(() => {
                connectBtn.innerHTML = original;
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy: ', err);
            // Fallback
            prompt("Copia el texto manualmente:", text);
        });
    }

    scanPortsBtn.addEventListener('click', async () => {
        if (!currentServerIP) {
            alert('No hay IP de servidor disponible para escanear.');
            return;
        }

        let ip = currentServerIP;

        // Clean IP from various formats
        if (ip.includes(":")) ip = ip.split(':')[0];
        try {
            if (ip.includes("http")) ip = new URL(ip).hostname;
        } catch (e) {
            console.warn('Failed to parse URL:', e);
        }

        // Validate IP format
        const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$/;
        if (!ipRegex.test(ip)) {
            alert('IP no válida para escaneo de puertos.');
            return;
        }

        scanPortsBtn.disabled = true;
        scanPortsBtn.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2px;margin:0;display:inline-block;vertical-align:middle;margin-right:5px;"></div> Escaneando...';
        portsResultEl.innerHTML = '<span style="color:var(--text-muted);">Iniciando escaneo...</span>';

        const ports = Object.keys(PORT_DESCRIPTIONS).map(p => parseInt(p));
        const results = [];
        const batchSize = 3; // Reduced for better reliability
        const portsToScan = ports.slice(0, 15); // Scan top 15 most common ports

        let scannedCount = 0;
        const totalPorts = portsToScan.length;

        for (let i = 0; i < portsToScan.length; i += batchSize) {
            const batch = portsToScan.slice(i, i + batchSize);

            // Update progress
            portsResultEl.innerHTML = `<span style="color:var(--text-muted);">Escaneando puertos... ${scannedCount}/${totalPorts}</span>`;

            const promises = batch.map(port => checkPort(ip, port));
            const batchResults = await Promise.all(promises);

            const openPorts = batchResults.filter(r => r !== null);
            results.push(...openPorts);

            scannedCount += batch.length;

            // Show partial results in real-time
            if (openPorts.length > 0) {
                renderPorts(results, false); // Don't show "no ports" message yet
            }
        }

        // Final render
        renderPorts(results, true);

        scanPortsBtn.disabled = false;
        scanPortsBtn.innerHTML = '<i class="fa-solid fa-radar"></i> Escanear Puertos';
    });

    async function checkPort(ip, port) {
        // Simple and accurate: try direct connection with timing
        const startTime = performance.now();
        const targetUrl = (port === 443 || port === 8443) ? `https://${ip}:${port}/` : `http://${ip}:${port}/`;

        try {
            // Try direct fetch with no-cors (allows connection attempt)
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3000);

            await fetch(targetUrl, {
                method: 'HEAD',
                mode: 'no-cors',
                cache: 'no-store',
                signal: controller.signal
            });

            clearTimeout(timeoutId);
            const elapsed = performance.now() - startTime;

            // If we got here without error, port responded
            console.log(`✅ Port ${port} is OPEN (${elapsed.toFixed(0)}ms)`);
            return port;
        } catch (error) {
            const elapsed = performance.now() - startTime;

            // Analyze error type and timing
            if (error.name === 'AbortError') {
                // Timeout - port might be filtered/firewalled
                console.log(`❌ Port ${port} TIMEOUT (${elapsed.toFixed(0)}ms)`);
                return null;
            } else if (elapsed < 100) {
                // Very fast error = connection refused (port closed)
                console.log(`❌ Port ${port} CLOSED - Connection Refused (${elapsed.toFixed(0)}ms)`);
                return null;
            } else {
                // Slow error but not timeout - might be open but rejecting request
                console.log(`⚠️ Port ${port} FILTERED/PROTECTED (${elapsed.toFixed(0)}ms)`);
                return null;
            }
        }
    }

    // Method 4: Proxy-based check (fallback)
    async function checkPortProxy(ip, port) {
        const targetUrl = (port === 443 || port === 8443) ? `https://${ip}:${port}/` : `http://${ip}:${port}/`;

        const proxies = [
            `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
            `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`
        ];

        for (const proxyUrl of proxies) {
            try {
                const response = await fetch(proxyUrl, {
                    signal: AbortSignal.timeout(2000)
                });

                if (response) return true;
            } catch (e) {
                continue;
            }
        }

        return false;
    }

    function renderPorts(openPorts, isFinal = true) {
        if (openPorts.length === 0 && isFinal) {
            portsResultEl.innerHTML = `
                <div style="text-align:center; padding:2rem; color:var(--text-muted);">
                    <i class="fa-brands fa-discord" style="font-size:3rem; margin-bottom:1rem; color:var(--accent);"></i>
                    <p style="font-size:1.1rem; margin-bottom:0.5rem; color:var(--text-main);">No se detectaron puertos HTTP abiertos</p>
                    <p style="font-size:0.95rem; margin-bottom:1.5rem;">Para escanear más puertos entra a nuestro Discord y utiliza el bot</p>
                    <a href="https://discord.gg/nUy6Vjr9YU" target="_blank" style="display:inline-flex; align-items:center; gap:0.5rem; padding:0.8rem 1.5rem; background:var(--accent); color:white; text-decoration:none; border-radius:8px; font-weight:600; transition:all 0.3s;">
                        <i class="fa-brands fa-discord"></i> Únete al Discord
                    </a>
                </div>
            `;
            return;
        }

        portsResultEl.innerHTML = '';

        // Sort ports numerically
        openPorts.sort((a, b) => a - b);

        openPorts.forEach(port => {
            const span = document.createElement('span');
            span.className = 'tag-item';
            span.style.borderColor = '#22c55e';
            span.style.color = '#22c55e';
            span.style.display = 'inline-block';
            span.style.marginBottom = '5px';
            span.style.marginRight = '5px';
            span.style.background = 'rgba(34, 197, 94, 0.1)';
            span.style.padding = '0.5rem 1rem';
            span.style.borderRadius = '8px';
            span.style.border = '1px solid';
            span.style.fontSize = '0.9rem';
            span.innerHTML = `<i class="fa-solid fa-check"></i> <b>${port}</b>: ${PORT_DESCRIPTIONS[port] || 'Desconocido'}`;
            portsResultEl.appendChild(span);
        });

        // Add summary if final
        if (isFinal && openPorts.length > 0) {
            const summary = document.createElement('div');
            summary.style.marginTop = '15px';
            summary.style.padding = '1rem';
            summary.style.background = 'rgba(34, 197, 94, 0.05)';
            summary.style.borderRadius = '8px';
            summary.style.border = '1px solid rgba(34, 197, 94, 0.2)';
            summary.style.fontSize = '0.9rem';
            summary.style.color = 'var(--success)';
            summary.innerHTML = `<i class="fa-solid fa-circle-check"></i> Se encontraron <b>${openPorts.length}</b> puerto(s) abierto(s) y verificado(s)`;
            portsResultEl.appendChild(summary);
        }
    }
});

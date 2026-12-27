const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { URL } = require("url");
const { execFile } = require("child_process");

const PORT = Number(process.env.PORT) || 3030;
const ROOT = __dirname;

const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 32, keepAliveMsecs: 15000 });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 32, keepAliveMsecs: 15000 });
const redirectCache = new Map(); // originalUrl -> { finalUrl, expiresAt }

function getCachedRedirect(url) {
  const hit = redirectCache.get(url);
  if (!hit) return url;
  if (Date.now() > hit.expiresAt) {
    redirectCache.delete(url);
    return url;
  }
  return hit.finalUrl;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function proxyRequest(targetUrl, req, res, redirects = 0, downloadName = "", originalUrl = "") {
  if (redirects === 0) {
    originalUrl = targetUrl;
    targetUrl = getCachedRedirect(targetUrl);
  }
  if (redirects > 5) {
    res.writeHead(502, { "Content-Type": "text/plain" });
    res.end("Too many redirects");
    return;
  }
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain" });
    res.end("Invalid URL");
    return;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    res.writeHead(400, { "Content-Type": "text/plain" });
    res.end("Unsupported protocol");
    return;
  }

  const client = parsed.protocol === "https:" ? https : http;
  const agent = parsed.protocol === "https:" ? httpsAgent : httpAgent;
  const headers = {
    "User-Agent": "IPTVSmartersPro",
    Accept: "*/*",
    Connection: "keep-alive",
  };
  if (req.headers.range) headers.Range = req.headers.range;

  const method = req.method === "HEAD" ? "HEAD" : "GET";
  const proxyReq = client.request(
    parsed,
    { method, headers, agent, timeout: 30000 },
    (proxyRes) => {
      if (
        proxyRes.statusCode >= 300 &&
        proxyRes.statusCode < 400 &&
        proxyRes.headers.location
      ) {
        const nextUrl = new URL(proxyRes.headers.location, parsed).toString();
        if (originalUrl) {
          redirectCache.set(originalUrl, { finalUrl: nextUrl, expiresAt: Date.now() + 10 * 60 * 1000 });
        }
        proxyRes.resume();
        proxyRequest(nextUrl, req, res, redirects + 1, downloadName, originalUrl);
        return;
      }

      const outHeaders = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "*",
      };
      if (proxyRes.headers["content-type"]) {
        outHeaders["Content-Type"] = proxyRes.headers["content-type"];
      }
      if (proxyRes.headers["content-length"]) {
        outHeaders["Content-Length"] = proxyRes.headers["content-length"];
      }
      if (proxyRes.headers["content-range"]) {
        outHeaders["Content-Range"] = proxyRes.headers["content-range"];
      }
      if (proxyRes.headers["accept-ranges"]) {
        outHeaders["Accept-Ranges"] = proxyRes.headers["accept-ranges"];
      }

      // Rewrite relative HLS playlist URLs so segments also go through /proxy
      const ct = String(proxyRes.headers["content-type"] || "").toLowerCase();
      const isM3u8 =
        parsed.pathname.toLowerCase().endsWith(".m3u8") ||
        ct.includes("mpegurl") ||
        ct.includes("x-mpegurl");

      if (isM3u8 && proxyRes.statusCode === 200) {
        const chunks = [];
        proxyRes.on("data", (c) => chunks.push(c));
        proxyRes.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          const rewritten = text
            .split(/\r?\n/)
            .map((line) => {
              const trimmed = line.trim();
              if (!trimmed || trimmed.startsWith("#")) {
                return line.replace(/URI="([^"]+)"/gi, (_, u) => {
                  const abs = new URL(u, parsed).toString();
                  return `URI="/proxy?url=${encodeURIComponent(abs)}"`;
                });
              }
              const abs = new URL(trimmed, parsed).toString();
              return `/proxy?url=${encodeURIComponent(abs)}`;
            })
            .join("\n");
          delete outHeaders["Content-Length"];
          outHeaders["Content-Type"] = "application/vnd.apple.mpegurl; charset=utf-8";
          res.writeHead(200, outHeaders);
          res.end(rewritten);
        });
        return;
      }

      if (downloadName) {
        const cleanAscii = downloadName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "");
        outHeaders["Content-Disposition"] = `attachment; filename="${cleanAscii || "video.mp4"}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
      }

      res.setTimeout(0);
      if (res.socket) res.socket.setNoDelay(true);
      res.writeHead(proxyRes.statusCode || 200, outHeaders);
      proxyRes.on("error", () => {
        if (!res.writableEnded) res.end();
      });
      proxyRes.pipe(res);
    }
  );

  proxyReq.on("timeout", () => {
    proxyReq.destroy();
    if (!res.headersSent) {
      res.writeHead(504, { "Content-Type": "text/plain" });
      res.end("Upstream timeout");
    }
  });

  proxyReq.on("error", (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain" });
      res.end("Proxy error: " + err.message);
    }
  });

  res.on("close", () => {
    if (!res.writableEnded) proxyReq.destroy();
  });
  proxyReq.end();
}

function fetchJson(targetUrl) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === "https:" ? https : http;
    const req = client.get(
      parsed,
      { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, timeout: 10000 },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          fetchJson(new URL(res.headers.location, parsed).toString()).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on("timeout", () => { req.destroy(); reject(new Error("Timeout")); });
    req.on("error", reject);
  });
}

async function handleAutoSubs(reqUrl, res) {
  const qRaw = String(reqUrl.searchParams.get("q") || "").trim();
  const type = reqUrl.searchParams.get("type") === "series" ? "series" : "movie";
  const season = Number(reqUrl.searchParams.get("season") || 1);
  const episode = Number(reqUrl.searchParams.get("episode") || 1);

  const sendJson = (obj, code = 200) => {
    res.writeHead(code, {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify(obj));
  };

  if (!qRaw) return sendJson({ ok: false, eng: [], ara: [] });

  try {
    const slug = qRaw.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, "_").replace(/^_+|_+$/g, "");
    const firstChar = /^[a-z0-9]/.test(slug) ? slug[0] : "x";
    const imdbData = await fetchJson(`https://v3.sg.media-imdb.com/suggestion/${firstChar}/${encodeURIComponent(slug)}.json`);
    const list = Array.isArray(imdbData && imdbData.d) ? imdbData.d : [];
    const hit = list.find((x) => x && /^tt\d+$/.test(String(x.id || "")) && (type === "series" ? /tv/i.test(String(x.qid || x.q || "")) : true))
      || list.find((x) => x && /^tt\d+$/.test(String(x.id || "")));
    if (!hit) return sendJson({ ok: false, eng: [], ara: [] });

    const subEndpoint = type === "series"
      ? `https://opensubtitles-v3.strem.io/subtitles/series/${hit.id}:${season}:${episode}.json`
      : `https://opensubtitles-v3.strem.io/subtitles/movie/${hit.id}.json`;
    const subData = await fetchJson(subEndpoint);
    const allSubs = Array.isArray(subData && subData.subtitles) ? subData.subtitles : [];

    const pickBest = (langCode) => {
      return allSubs
        .filter((s) => s && s.lang === langCode && s.url && !/\.ass$/i.test(String(s.subtitleFileName || "")))
        .sort((a, b) => {
          const score = (x) =>
            (/bluray|webrip|web-dl|1080|720/i.test(String(x.subtitleFileName || "")) ? 5 : 0) -
            (/cam|hdcam|ts\b/i.test(String(x.subtitleFileName || "")) ? 10 : 0);
          return score(b) - score(a);
        })
        .slice(0, 2)
        .map((s) => ({ url: s.url, name: s.subtitleFileName || langCode }));
    };

    return sendJson({
      ok: true,
      imdbId: hit.id,
      title: hit.l || qRaw,
      eng: pickBest("eng"),
      ara: pickBest("ara"),
    });
  } catch (err) {
    return sendJson({ ok: false, error: err.message, eng: [], ara: [] });
  }
}

const DOWNLOAD_DIR = "D:\\prison break";
let currentDownload = { active: false, filename: "", bytes: 0, totalBytes: 0 };

function downloadToDisk(targetUrl, destPath, redirects = 0, abortSignal = null) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error("Too many redirects"));
    if (abortSignal && abortSignal.aborted) return reject(new Error("Aborted"));
    const baseName = path.basename(destPath);
    try {
      if (fs.existsSync(destPath) && fs.statSync(destPath).size > 5 * 1024 * 1024) {
        currentDownload = { active: false, filename: baseName, bytes: fs.statSync(destPath).size, totalBytes: fs.statSync(destPath).size };
        console.log(`[save-download] Skipping already downloaded ${baseName}`);
        return resolve({ path: destPath, skipped: true });
      }
    } catch (_) {}
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      return reject(new Error("Invalid URL"));
    }
    const client = parsed.protocol === "https:" ? https : http;
    const agent = parsed.protocol === "https:" ? httpsAgent : httpAgent;
    const partPath = `${destPath}.part`;
    let activeReq = null;
    let activeStream = null;
    const onAbort = () => {
      if (activeReq) activeReq.destroy(new Error("Aborted"));
      if (activeStream) activeStream.destroy();
      fs.unlink(partPath, () => {});
    };
    if (abortSignal) abortSignal.addEventListener("abort", onAbort, { once: true });

    activeReq = client.request(
      parsed,
      { method: "GET", headers: { "User-Agent": "IPTVSmartersPro", Accept: "*/*" }, agent, timeout: 60000 },
      (resp) => {
        if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location) {
          const nextUrl = new URL(resp.headers.location, parsed).toString();
          resp.resume();
          if (abortSignal) abortSignal.removeEventListener("abort", onAbort);
          downloadToDisk(nextUrl, destPath, redirects + 1, abortSignal).then(resolve, reject);
          return;
        }
        if (resp.statusCode < 200 || resp.statusCode >= 300) {
          resp.resume();
          if (abortSignal) abortSignal.removeEventListener("abort", onAbort);
          return reject(new Error(`HTTP ${resp.statusCode}`));
        }
        const totalBytes = Number(resp.headers["content-length"]) || 0;
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        const fileStream = fs.createWriteStream(partPath);
        activeStream = fileStream;
        let bytes = 0;
        currentDownload = { active: true, filename: baseName, bytes: 0, totalBytes };
        resp.on("data", (chunk) => {
          bytes += chunk.length;
          currentDownload.bytes = bytes;
        });
        resp.pipe(fileStream);
        fileStream.on("finish", () => {
          if (abortSignal) abortSignal.removeEventListener("abort", onAbort);
          currentDownload.active = false;
          fileStream.close(() => {
            if (bytes === 0 || (totalBytes > 0 && bytes < totalBytes)) {
              fs.unlink(partPath, () => {});
              return reject(new Error(`Incomplete download (${bytes}/${totalBytes} bytes)`));
            }
            fs.rename(partPath, destPath, (renErr) => {
              if (renErr) return reject(renErr);
              console.log(`[save-download] Saved ${baseName} (${(bytes / 1048576).toFixed(1)} MB)`);
              resolve({ path: destPath, skipped: false });
            });
          });
        });
        fileStream.on("error", (err) => {
          if (abortSignal) abortSignal.removeEventListener("abort", onAbort);
          fs.unlink(partPath, () => {});
          reject(err);
        });
        resp.on("error", (err) => {
          if (abortSignal) abortSignal.removeEventListener("abort", onAbort);
          fileStream.destroy();
          fs.unlink(partPath, () => {});
          reject(err);
        });
      }
    );
    activeReq.on("error", (err) => {
      if (abortSignal) abortSignal.removeEventListener("abort", onAbort);
      fs.unlink(partPath, () => {});
      reject(err);
    });
    activeReq.on("timeout", () => {
      activeReq.destroy(new Error("Download timeout"));
    });
    activeReq.end();
  });
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url, `http://localhost:${PORT}`);

  if (reqUrl.pathname === "/pick-folder") {
    const sendJson = (obj, code = 200) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(obj));
    };
    const psCmd = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "$owner = New-Object System.Windows.Forms.Form",
      "$owner.TopMost = $true",
      "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog",
      "$dlg.Description = 'اختر مجلد الحفظ لجميع الملفات'",
      `$dlg.SelectedPath = '${DOWNLOAD_DIR.replace(/'/g, "''")}'`,
      "if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }",
      "$owner.Dispose()",
    ].join("; ");
    execFile("powershell", ["-NoProfile", "-STA", "-Command", psCmd], { timeout: 120000 }, (err, stdout) => {
      if (err) return sendJson({ ok: false, error: err.message });
      const chosen = String(stdout || "").trim();
      if (!chosen) return sendJson({ ok: false, cancelled: true });
      sendJson({ ok: true, dir: chosen });
    });
    return;
  }

  if (reqUrl.pathname === "/downloaded-list") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
    const targetDir = String(reqUrl.searchParams.get("dir") || "").trim() || DOWNLOAD_DIR;
    let files = [];
    try {
      if (fs.existsSync(targetDir)) {
        files = fs.readdirSync(targetDir).filter((f) => {
          if (f.endsWith(".part")) return false;
          try {
            return fs.statSync(path.join(targetDir, f)).size > 5 * 1024 * 1024;
          } catch {
            return false;
          }
        });
      }
    } catch (_) {}
    res.end(JSON.stringify({ ok: true, dir: targetDir, files }));
    return;
  }

  if (reqUrl.pathname === "/download-status") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
    const mb = Number((currentDownload.bytes / 1048576).toFixed(1));
    const totalMb = Number((currentDownload.totalBytes / 1048576).toFixed(1));
    const pct = totalMb > 0 ? Math.min(100, Math.round((currentDownload.bytes / currentDownload.totalBytes) * 100)) : 0;
    res.end(JSON.stringify({ ...currentDownload, mb, totalMb, pct }));
    return;
  }

  if (reqUrl.pathname === "/save-download") {
    req.setTimeout(0);
    res.setTimeout(0);
    const target = reqUrl.searchParams.get("url");
    const rawName = String(reqUrl.searchParams.get("filename") || "video.mp4");
    const safeName = rawName.replace(/[<>:"/\\|?*\x00-\x1f]+/g, "_").trim() || "video.mp4";
    const targetDir = String(reqUrl.searchParams.get("dir") || "").trim() || DOWNLOAD_DIR;
    const sendJson = (obj, code = 200) => {
      if (res.writableEnded) return;
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(obj));
    };
    if (!target) return sendJson({ ok: false, error: "Missing ?url=" }, 400);
    const destPath = path.join(targetDir, safeName);
    const ac = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) ac.abort();
    });
    console.log(`[save-download] Starting ${safeName}`);
    downloadToDisk(target, destPath, 0, ac.signal)
      .then((info) => sendJson({ ok: true, path: info.path, skipped: Boolean(info.skipped) }))
      .catch((err) => {
        console.error(`[save-download] Failed ${safeName}: ${err.message}`);
        sendJson({ ok: false, error: err.message }, 502);
      });
    return;
  }

  if (reqUrl.pathname === "/recognize-song" && req.method === "POST") {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total <= 6 * 1024 * 1024) chunks.push(c);
    });
    req.on("end", () => {
      const sendJson = (obj, code = 200) => {
        if (res.writableEnded) return;
        res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
        res.end(JSON.stringify(obj));
      };
      let payload;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return sendJson({ ok: false, error: "Invalid JSON" }, 400);
      }
      const audioB64 = String(payload.audioBase64 || "").trim();
      if (!audioB64) return sendJson({ ok: false, error: "No audio captured" }, 400);

      const form = new URLSearchParams({
        api_token: process.env.AUDD_API_TOKEN || "test",
        audio: audioB64,
        return: "apple_music,spotify",
      }).toString();

      const apiReq = https.request(
        "https://api.audd.io/",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "Content-Length": Buffer.byteLength(form),
          },
          timeout: 20000,
        },
        (apiRes) => {
          const out = [];
          apiRes.on("data", (d) => out.push(d));
          apiRes.on("end", () => {
            try {
              const data = JSON.parse(Buffer.concat(out).toString("utf8"));
              if (data.status === "success" && data.result) {
                return sendJson({ ok: true, result: data.result });
              }
              return sendJson({
                ok: false,
                error: (data.error && data.error.error_message) || "لم يتم التعرف على الأغنية",
              });
            } catch {
              return sendJson({ ok: false, error: "تعذر قراءة استجابة خدمة التعرف" }, 502);
            }
          });
        }
      );
      apiReq.on("error", (err) => sendJson({ ok: false, error: err.message }, 502));
      apiReq.write(form);
      apiReq.end();
    });
    return;
  }

  if (reqUrl.pathname === "/auto-subs") {
    handleAutoSubs(reqUrl, res);
    return;
  }

  if (reqUrl.pathname === "/proxy") {
    const target = reqUrl.searchParams.get("url");
    if (!target) {
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end("Missing ?url=");
      return;
    }
    const dl = reqUrl.searchParams.get("download") === "1"
      ? (reqUrl.searchParams.get("filename") || "video.mp4")
      : "";
    proxyRequest(target, req, res, 0, dl);
    return;
  }

  let filePath = reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname;
  const fullPath = path.normalize(path.join(ROOT, filePath));
  if (!fullPath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`Xtream IPTV Player running at http://localhost:${PORT}`);
});

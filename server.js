const http = require("http");
const https = require("https");

const PORT = process.env.PORT || 3000;
const GOOGLE_TTS_KEY = process.env.GOOGLE_TTS_KEY; // закрытый ключ, задаётся в Render

if (!GOOGLE_TTS_KEY) {
  console.warn("⚠️ GOOGLE_TTS_KEY is not set");
}

/* Формируем JSON для Google TTS */
function buildTTSRequestBody(text, lang) {
  // lang: 'he' или 'ru'
  let languageCode = "he-IL";
  let voiceName = "he-IL-Standard-A";

  if (lang === "ru") {
    languageCode = "ru-RU";
    voiceName = "ru-RU-Standard-A";
  }

  return JSON.stringify({
    input: { text },
    voice: {
      languageCode,
      name: voiceName
    },
    audioConfig: {
      audioEncoding: "MP3",
      speakingRate: 1.0
    }
  });
}

/* Запрос к Google Text-to-Speech API */
function callGoogleTTS(text, lang, callback) {
  const body = buildTTSRequestBody(text, lang);

  const options = {
    hostname: "texttospeech.googleapis.com",
    path: `/v1/text:synthesize?key=${GOOGLE_TTS_KEY}`,
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body)
    }
  };

  const req = https.request(options, (res) => {
    let data = "";

    res.on("data", chunk => {
      data += chunk.toString("utf8");
    });

    res.on("end", () => {
      try {
        const json = JSON.parse(data);
        if (!json.audioContent) {
          return callback(new Error("No audioContent in Google TTS response: " + data));
        }
        const audioBuffer = Buffer.from(json.audioContent, "base64");
        callback(null, audioBuffer);
      } catch (err) {
        callback(err);
      }
    });
  });

  req.on("error", (err) => callback(err));
  req.write(body);
  req.end();
}

/* Разрешаем CORS для любого клиента, чтобы браузер мог обращаться */
function sendCORSHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

/* HTTP сервер */
const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    sendCORSHeaders(res);
    res.writeHead(204);
    return res.end();
  }

  if (req.url === "/api/tts" && req.method === "POST") {
    sendCORSHeaders(res);

    let body = "";
    req.on("data", chunk => {
      body += chunk.toString("utf8");
    });

    req.on("end", () => {
      try {
        const json = JSON.parse(body || "{}");
        const text = (json.text || "").toString();
        const lang = (json.lang || "he").toString(); // 'he' или 'ru'

        if (!text.trim()) {
          res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          return res.end(JSON.stringify({ error: "Missing text" }));
        }

        callGoogleTTS(text, lang, (err, audioBuffer) => {
          if (err) {
            console.error("TTS error:", err);
            res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
            return res.end(JSON.stringify({ error: "TTS failed" }));
          }

          res.writeHead(200, {
            "Content-Type": "audio/mpeg",
            "Content-Length": audioBuffer.length
          });
          res.end(audioBuffer);
        });
      } catch (e) {
        console.error("Bad JSON:", e);
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Bad JSON" }));
      }
    });

    return;
  }

  // Любой другой путь = Not Found
  sendCORSHeaders(res);
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

server.listen(PORT, () => {
  console.log("TTS server running on port", PORT);
});

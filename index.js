const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
  DisconnectReason
} = require("@whiskeysockets/baileys");
const pino = require("pino");
const express = require("express");
const fs = require("fs");

// --- AYARLARINIZI BURAYA YAZIN ---
const KENDI_NUMARAN = "38267522686"; // Başında + veya 0 olmadan ülke koduyla yazın
const GRUP_ADI = "TÜREME AVLAMA";  // Mesaj atılacak WhatsApp grubunun tam adı
const SANIYE = 25;                   // Kaç saniyede bir mesaj atılacağı

const MESAJLAR = [
  "KİMSE."
];
// --------------------------------

const app = express();
const port = process.env.PORT || 10000;
let durumBilgisi = "Bot başlatılıyor, lütfen 5-10 saniye bekleyin...";
let mesajSayaci = 0;
let mesajDongusu = null;

app.get("/", (req, res) => {
  res.send(`
    <html>
      <head>
        <meta charset="utf-8">
        <meta http-equiv="refresh" content="5">
        <title>WhatsApp Bot Durumu</title>
      </head>
      <body style="font-family: sans-serif; padding: 20px;">
        <h1>WhatsApp Grup Botu</h1>
        <p style="font-size: 18px;"><b>Durum:</b> ${durumBilgisi}</p>
        <small>Sayfa her 5 saniyede bir otomatik yenilenir.</small>
      </body>
    </html>
  `);
});

app.listen(port, () => console.log("Sunucu aktif: " + port));

async function botuBaslat() {
  const { state, saveCreds } = await useMultiFileAuthState("auth_info");
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
    auth: state,
    browser: Browsers.ubuntu("Chrome"), // WhatsApp'ın kodu reddetmesini önleyen standart tarayıcı tanımı
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 0,
    keepAliveIntervalMs: 10000
  });

  sock.ev.on("creds.update", saveCreds);

  // Eşleştirme kodu sadece kayıtlı oturum yoksa ve bağlantı hazır olduğunda 1 kez istenir
  if (!sock.authState.creds.registered) {
    setTimeout(async () => {
      try {
        const temizNumara = KENDI_NUMARAN.replace(/[^0-9]/g, "");
        const kod = await sock.requestPairingCode(temizNumara);
        const formatliKod = kod?.match(/.{1,4}/g)?.join("-") || kod;
        durumBilgisi = `Eşleştirme Kodunuz: <span style="color: green; font-size: 24px;">${formatliKod}</span> (Hemen WhatsApp'a girin)`;
        console.log("========================================");
        console.log("YENİ EŞLEŞTİRME KODU:", formatliKod);
        console.log("========================================");
      } catch (err) {
        durumBilgisi = "Kod alınamadı, yeniden deneniyor: " + err.message;
        console.error("Eşleştirme kodu hatası:", err);
      }
    }, 4000);
  }

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect } = update;

    if (connection === "open") {
      durumBilgisi = "WhatsApp'a başarıyla bağlanıldı! Bot aktif.";
      console.log("WhatsApp bağlantısı başarılı!");

      if (mesajDongusu) clearInterval(mesajDongusu);

      mesajDongusu = setInterval(async () => {
        try {
          const gruplar = await sock.groupFetchAllParticipating();
          const hedefGrup = Object.values(gruplar).find(
            (g) => g.subject.trim() === GRUP_ADI.trim()
          );

          if (hedefGrup) {
            const gonderilecekMesaj = MESAJLAR[mesajSayaci % MESAJLAR.length];
            await sock.sendMessage(hedefGrup.id, { text: gonderilecekMesaj });
            mesajSayaci++;
            durumBilgisi = `Aktif - "${GRUP_ADI}" grubuna ${mesajSayaci} mesaj gönderildi.`;
          } else {
            durumBilgisi = `Bağlı, ancak "${GRUP_ADI}" isimli grup bulunamadı.`;
          }
        } catch (e) {
          console.error("Mesaj gönderme hatası:", e);
        }
      }, SANIYE * 1000);
    }

    if (connection === "close") {
      if (mesajDongusu) clearInterval(mesajDongusu);
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const tekrarBaglan = statusCode !== DisconnectReason.loggedOut;

      console.log("Bağlantı kapandı. Kod:", statusCode, "Tekrar bağlanılacak mı:", tekrarBaglan);

      if (!tekrarBaglan) {
        // Çıkış yapıldıysa eski oturum dosyalarını temizleyip sıfırdan kod üretir
        fs.rmSync("auth_info", { recursive: true, force: true });
        durumBilgisi = "Oturum kapatıldı, yeni kod için yeniden başlatılıyor...";
      } else {
        durumBilgisi = "Bağlantı koptu, 5 saniye içinde yeniden bağlanılıyor...";
      }

      setTimeout(botuBaslat, 5000);
    }
  });
}

botuBaslat();

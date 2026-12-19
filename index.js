const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
  DisconnectReason
} = require("@whiskeysockets/baileys");
const pino = require("pino");
const express = require("express");
const QRCode = require("qrcode");
const fs = require("fs");

// --- AYARLARINIZI BURAYA YAZIN ---
const GRUP_ADI = "TÜREME AVLAMA"; // Mesaj atılacak WhatsApp grubunun tam adı
const SANIYE = 25;                  // Kaç saniyede bir mesaj atılacağı

const MESAJLAR = [
  "KİMSE."
];
// --------------------------------

const app = express();
const port = process.env.PORT || 10000;
let durumBilgisi = "QR kod hazırlanıyor, lütfen bekleyin...";
let qrResimUrl = "";
let mesajSayaci = 0;
let mesajDongusu = null;

app.get("/", (req, res) => {
  res.send(`
    <html>
      <head>
        <meta charset="utf-8">
        <meta http-equiv="refresh" content="5">
        <title>WhatsApp Bot QR</title>
      </head>
      <body style="font-family: sans-serif; text-align: center; padding: 30px;">
        <h1>WhatsApp Grup Botu</h1>
        <p style="font-size: 18px;"><b>Durum:</b> ${durumBilgisi}</p>
        ${qrResimUrl ? `<img src="${qrResimUrl}" style="width: 280px; height: 280px; border: 2px solid #ccc; padding: 10px;" />` : ""}
        <p><small>Sayfa her 5 saniyede bir otomatik yenilenir.</small></p>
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
    browser: Browsers.ubuntu("Chrome")
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      qrResimUrl = await QRCode.toDataURL(qr);
      durumBilgisi = "Aşağıdaki QR Kodu WhatsApp'tan okutun:";
    }

    if (connection === "open") {
      qrResimUrl = "";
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

      if (!tekrarBaglan) {
        fs.rmSync("auth_info", { recursive: true, force: true });
        durumBilgisi = "Oturum kapatıldı, yeni QR kod hazırlanıyor...";
      } else {
        durumBilgisi = "Bağlantı koptu, yeniden bağlanılıyor...";
      }

      setTimeout(botuBaslat, 5000);
    }
  });
}

botuBaslat();

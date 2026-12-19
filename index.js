const { default: makeWASocket, useMultiFileAuthState, delay, DisconnectReason, fetchLatestBaileysVersion } = require("@whiskeysockets/baileys");
const pino = require("pino");
const express = require("express");

// --- AYARLARINIZI BURAYA YAZIN ---
const KENDI_NUMARAN = "38267522686";       // Başında + veya 0 olmadan ülke koduyla numaranız (TR için 905..., Vietnam için 84...)
const GRUP_ADI = "TÜREME AVLAMA"; // Mesaj atılacak WhatsApp grubunun birebir adı
const SANIYE = 4;                         // Kaç saniyede bir mesaj atılsın? (Ban yememek için en az 30)

const MESAJLAR = `
ANAN 1N
AM 1NA
ÇAKACAĞ1M
ANAN1N
GÖTÜNE
YARRAĞIMI
GÖTÜNE
PARMAĞ1M1
SOKACAĞ1M
ANAN1
DEL1K
DEŞ1K
EDECEĞ1M
ANAN1N
AM1NA
MİCROPHONE
SOKACAĞ1M
O
ANAN1N
AM1NA
ASMA
KİLİT
ASACAĞ1M
O
ANAN1
SİKİMDE
GEÇİRECEĞİM
O
ANAN1N
AM1NA
DUBEL
ÇAKACAĞ1M
SEN1N
O
ANAN1N
AM1NA
TEKME
ATACAĞ1M
SEN1N
O
ANAN1N
GÖZÜNÜ
PÖRTLETECEĞİM
SEN1N
O
ANAN1N
AM1NA
VURUCAĞ1M
SEN1N
O
ANAN1
SİKE
SİKE
MAL
EDECEĞİM
`;
// ---------------------------------

const app = express();
const port = process.env.PORT || 10000;
let durumBilgisi = "Hazırlanıyor... 5 saniye sonra sayfayı yenileyin.";

app.get("/", (req, res) => {
    res.send(`<h1>WhatsApp Grup Botu</h1><p>Durum: <b>${durumBilgisi}</b></p>`);
});

app.listen(port, () => console.log("Sunucu aktif: " + port));

async function botuBaslat() {
    const { state, saveCreds } = await useMultiFileAuthState("oturum_dosyasi");
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        logger: pino({ level: "silent" }),
        browser: ["Windows", "Chrome", "110.0.5481.178"]
    });

    if (!sock.authState.creds.registered) {
        await delay(4000);
        try {
            const kod = await sock.requestPairingCode(KENDI_NUMARAN);
            durumBilgisi = "WHATSAPP ESLESTIRME KODUNUZ: " + kod;
            console.log("WHATSAPP ESLESTIRME KODUNUZ: " + kod);
        } catch (err) {
            durumBilgisi = "Kod alma hatası: " + err.message;
        }
    }

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === "open") {
            const gruplar = await sock.groupFetchAllParticipating();
            const hedefGrup = Object.values(gruplar).find(g => g.subject.trim() === GRUP_ADI.trim());

            if (!hedefGrup) {
                durumBilgisi = `HATA: "${GRUP_ADI}" isimli grup bulunamadı! Grup adını kontrol edin.`;
                return;
            }

            durumBilgisi = `BAĞLANDI! "${hedefGrup.subject}" grubuna mesaj atılıyor.`;
            const satirlar = MESAJLAR.trim().split("\n").map(s => s.trim()).filter(s => s.length > 0);
            let sira = 0;

            setInterval(async () => {
                if (satirlar.length > 0) {
                    const mesaj = satirlar[sira % satirlar.length];
                    sira++;
                    try {
                        await sock.sendMessage(hedefGrup.id, { text: mesaj });
                    } catch (e) {}
                }
            }, SANIYE * 1000);
        }

        if (connection === "close") {
            const kod = lastDisconnect?.error?.output?.statusCode;
            if (kod !== DisconnectReason.loggedOut) {
                setTimeout(() => botuBaslat(), 3000);
            }
        }
    });
}

botuBaslat();

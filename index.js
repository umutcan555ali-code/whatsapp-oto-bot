const {
    default: makeWASocket,
    useMultiFileAuthState,
    delay,
    DisconnectReason,
    fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");
const pino = require("pino");
const express = require("express");

// --- AYARLARINIZI BURAYA YAZIN ---
const KENDI_NUMARAN = "38267522686"; // Başında + olmadan kendi numaranız
const GRUP_ADI = "TÜREME AVLAMA";    // Mesaj atılacak WhatsApp grubunun birebir adı
const SANIYE = 30;                   // Kaç saniyede bir mesaj atılsın?

const MESAJLAR = `
İNATLAŞIN BAKALIM DÜZENBAZ VELETLER.
`;
// ---------------------------------

const app = express();
const port = process.env.PORT || 10000;
let durumBilgisi = "Hazırlanıyor... Sayfayı 5 saniye sonra yenileyin.";
let mesajDongusu = null; // Eski zamanlayıcıları kontrol etmek için değişken

app.get("/", (req, res) => {
    res.send(`<h1>WhatsApp Grup Botu</h1><p>Durum: <b>${durumBilgisi}</b></p><p>Son Kontrol: ${new Date().toLocaleTimeString('tr-TR')}</p>`);
});

app.listen(port, () => console.log("Sunucu aktif: " + port));

async function botuBaslat() {
    // Önceki bağlantıdan kalan bir döngü varsa mutlaka temizle
    if (mesajDongusu) {
        clearInterval(mesajDongusu);
        mesajDongusu = null;
    }

    const { state, saveCreds } = await useMultiFileAuthState("oturum_dosyasi");
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        logger: pino({ level: "silent" }),
        browser: ["Ubuntu", "Chrome", "20.0.04"],
        keepAliveIntervalMs: 10000, // Bağlantıyı sürekli canlı tutar
        connectTimeoutMs: 60000
    });

    if (!sock.authState.creds.registered) {
        await delay(3000);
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
            console.log("WhatsApp bağlandı! Grup aranıyor...");

            try {
                const gruplar = await sock.groupFetchAllParticipating();
                const hedefGrup = Object.values(gruplar).find(g => g.subject.trim() === GRUP_ADI.trim());

                if (!hedefGrup) {
                    durumBilgisi = `HATA: "${GRUP_ADI}" isimli grup bulunamadı! Grup adını kontrol edin.`;
                    console.log(durumBilgisi);
                    return;
                }

                durumBilgisi = `BAĞLANDI! "${hedefGrup.subject}" grubuna ${SANIYE} saniyede bir mesaj atılıyor.`;
                const satirlar = MESAJLAR.trim().split("\n").map(s => s.trim()).filter(s => s.length > 0);
                let sira = 0;

                // Yeni döngüyü başlatmadan önce tekrar güvenlik kontrolü
                if (mesajDongusu) clearInterval(mesajDongusu);

                mesajDongusu = setInterval(async () => {
                    if (satirlar.length > 0) {
                        const mesaj = satirlar[sira % satirlar.length];
                        sira++;
                        try {
                            await sock.sendMessage(hedefGrup.id, { text: mesaj });
                            console.log("Gruba gönderildi:", mesaj);
                        } catch (e) {
                            console.log("Gönderim hatası:", e.message);
                        }
                    }
                }, SANIYE * 1000);

            } catch (err) {
                console.log("Grup çekme hatası:", err.message);
            }
        }

        if (connection === "close") {
            // Bağlantı koptuğunda mesaj atmayı hemen durdur
            if (mesajDongusu) {
                clearInterval(mesajDongusu);
                mesajDongusu = null;
            }

            const hataKodu = lastDisconnect?.error?.output?.statusCode;
            const tekrarBaglan = hataKodu !== DisconnectReason.loggedOut;

            durumBilgisi = `Bağlantı koptu (Kod: ${hataKodu}). Yeniden bağlanılıyor...`;
            console.log(durumBilgisi);

            if (tekrarBaglan) {
                // Hemen değil, 5 saniye bekleyip temiz bir şekilde bağlan
                setTimeout(() => botuBaslat(), 5000);
            } else {
                durumBilgisi = "Oturum kapatıldı. Render'ı yeniden başlatıp yeni kod alın.";
                process.exit(1);
            }
        }
    });
}

// Beklenmeyen hatalarda botun tamamen çökmesini engelle
process.on("uncaughtException", (err) => console.error("Yakalanmayan Hata:", err.message));
process.on("unhandledRejection", (err) => console.error("İşlenmeyen Reddetme:", err.message));

botuBaslat();

# Prompt tim WeTube — pilot UNO LUCK

Hubungkan Game Zone yang sudah ada ke katalog XDPLAY melalui backend WeTube. Adwin memilih **UNO LUCK**, ID katalog **`uno-luck`**, sebagai game pilot. Pakai engine, artwork, dan entri game yang sudah tersedia. Peluncuran menggunakan URL dari SDK. Di runtime native yang diperiksa, entry path adalah `/`. Alamat `xd-play.com/games/uno-luck/play` yang dipakai kartu Game Zone saat ini adalah halaman demo publik.

## Sumber dan ruang lingkup

| Komponen | Acuan |
| --- | --- |
| Kontrak bersama | `wetube-contract-lock.json` dalam paket UNO LUCK. Cocokkan revisi atau digest paket dengan XDPLAY sebelum uji bersama. |
| Core integration | `9dbit/XDPLAY@0bf53b020b6fb19ee2f53af9226c10f8d48cd625`, deployment Railway `432eb4e3-2b67-4a4e-855f-5d0a13cfbf29` |
| Native UNO LUCK | `9dbit/uno-luck@61a49abcf0a6994e27df796e1b3ee57423dd37c6`, deployment Railway `55204328-b2dc-4449-9a4f-ce8f36a3e3ba` |
| WeTube web yang diperiksa | `pt-drama-kreasi-indonesia/wetube/web@fc23e70c021440d00803e10e324f132e150a703a`, `components/games/game-zone.tsx` dan `lib/games/xdplay.ts` |

XDPLAY mengoperasikan gateway dan runtime. WeTube mengelola login, hak akses, tombol Main/Lanjutkan, dan tujuan kembali ke Game Zone. Pertahankan tampilan, autentikasi, dan alur bisnis WeTube yang sudah ada. Gunakan satu adapter untuk katalog provider. Pemberian akses tiap game dikelola di XDPLAY. 

## Implementasi backend dan Game Zone

1. Periksa branch kerja WeTube dan pakai modul integrasi server yang ada. Inisialisasi `createOperatorClient({origin, keyId, secret, environment, audience})` dari `provider-dashboard/sdk/operator-client.mjs` pada backend yang mendukung Node dan `node:crypto`. Gunakan key ID, secret, Core origin dan audience yang diterbitkan untuk operator WeTube. `environment` bernilai `sandbox`. Simpan kredensial di konfigurasi privat backend.
2. Baca `client.games()` dari backend. Cocokkan kartu berdasarkan ID persis `uno-luck`. Periksa grant dan status operasional sebelum mengaktifkan Main. Jika katalog operator belum memuat game, tampilkan sebagai belum tersedia. Gunakan pola yang sama untuk penambahan game melalui katalog XDPLAY.
3. Untuk Main, validasi login dan hak akses WeTube. Ambil `player_ref` stabil dari sesi pemain, dan `return_url` persis dari konfigurasi server. Simpan kunci idempotensi untuk aksi tersebut. Panggil SDK menggunakan ID yang telah diverifikasi melalui katalog.

```js
const result = await client.launch(
  { game_id: gameId, player_ref: playerRef, return_url: returnUrl },
  { idempotencyKey: actionId }
);
```

4. Sebelum navigasi, periksa game ID, operator, HTTPS origin, dan path terhadap konfigurasi onboarding. Redirect tab pemain yang sama ke `result.launch_url` lengkap dengan fragment sekali pakai. Kirim hasil secara privat dengan cache dinonaktifkan. Native UNO LUCK menangani penukaran fragment dan pemuatan konteks sesi. Redaksi URL launch, fragment, cookie dan header autentikasi dari log maupun analytics.
5. Untuk Lanjutkan setelah kembali ke Game Zone, gunakan pemain dan game yang sama, aksi baru, dan launch baru. Jika respons aksi yang sama terputus, ulangi dengan payload dan kunci aksi semula. Pergantian sesi dan pemulihan ronde adalah perilaku terpisah. Bukti QA pilot mencakup masuk kembali ke game. Pemulihan ronde yang belum selesai masih memerlukan bukti tersendiri.
6. Simpan asosiasi akun dengan sesi XDPLAY yang diterbitkan. Hubungkan logout WeTube ke `client.revokeSession(sessionId)` untuk sesi relevan milik akun. Uji bahwa akses berikutnya ditangani sesuai status sesi di Core.

## Wallet, rekonsiliasi dan draf invoice

WeTube memegang saldo pemain. Simpan setiap callback reserve sebagai debit dan setiap settlement sebagai kredit dengan `transaction_id`, `round_id`, nilai minor, mata uang, skala, dan status. Kredit nol tetap mendapat bukti. Pilih `protocol_version=2` dan `wallet_mode=seamless`. Gunakan secret callback wallet yang terpisah dari kredensial permintaan operator. Terapkan setiap transaksi satu kali, kembalikan bukti asli untuk retry identik dan tolak perubahan payload pada referensi yang sama. Ketika hasil callback belum pasti, gunakan API status sesuai kontrak sebelum mengambil tindakan lanjutan. Pertahankan bukti reversal untuk ronde yang dibatalkan.

Dari backend WeTube ambil `client.invoiceBasis({from,to,offset})` dan ikuti `evidence.next_offset` sampai `null`. Batas periode adalah `[from,to)` UTC menurut `round.finished_at`. Sertakan reserve dari sebelum periode jika settlement terjadi dalam periode. Mulai dari inventaris transaksi wallet WeTube. Petakan setiap ID ronde ke status dan waktu selesai Core, karena waktu callback kredit dapat mendahului `round.finished_at`. Cantumkan cutoff yang belum bisa dipastikan untuk ditinjau. Cocokkan seluruh `reserve_reference` dan `settlement_reference` dengan jurnal independen wallet WeTube. Simpan periode, deployment, digest, data sumber dan selisih. Pisahkan ronde tertunda atau dibatalkan untuk tindak lanjut. Draf memakai 2.000 bps dari stake ronde selesai, dibulatkan ke bawah per game. Nilai ini dipakai untuk simulasi sandbox. Persetujuan tarif, mata uang penagihan, konversi dan penerbitan invoice komersial masih terbuka.

## Uji penerimaan

Core sandbox berhasil di-deploy pada revisi pada tabel di atas. Suite Core 124/124, suite tambahan 4/4 dan suite operator 28/28 lulus. Di Google Chrome pada Mac SPARK, demo publik UNO LUCK menyelesaikan satu ronde tiga spin. Dalam pengujian API terpisah dengan operator sintetis, runtime UNO LUCK, Core, dan wallet referensi menyelesaikan ronde tanpa transaksi ganda saat retry. Alat rekonsiliasi WeTube mendapatkan `matched` menggunakan bukti debit dan kredit asli dari fixture tersebut. Penghapusan satu bukti menghasilkan `review_required`.

Untuk uji operator sebenarnya, admin XDPLAY menyiapkan identitas operator sandbox WeTube, grant `uno-luck`, origin wallet dan URL kembali. Gunakan mekanisme onboarding privat untuk secret. Tim WeTube menghubungkan identitas, callback wallet dan ekspor jurnal aktual. Jalankan Main, tiga spin, kembali, Lanjutkan, retry dan logout di **Google Chrome SPARK**. Simpan hasil dua jurnal dan cek saldo pemain sebelum dan sesudah. Verifikasi schema terautentikasi, origin, expiry dan pencabutan sesi. Status uji bersama masih menunggu onboarding dan adapter pemain.

## Perubahan WeTube yang dapat ditinjau

- Pembanding laporan dan jurnal pada backend, tujuh tes, penggunaan CLI serta format ekspor tersedia di [backend MR !15](https://gitlab.com/pt-drama-kreasi-indonesia/wetube/backend/-/merge_requests/15).
- Kebutuhan katalog, Main, Lanjutkan, wallet dan uji operator Game Zone dicatat pada [web MR !18](https://gitlab.com/pt-drama-kreasi-indonesia/wetube/web/-/merge_requests/18).

Kedua perubahan berada pada branch review. Pada uji akhir dengan wallet referensi, reserve 10 VCOIN, settlement 0 dan draf 2 cocok di kedua sisi. Uji terpisah dengan reserve 10 dan settlement 20 juga menghasilkan draf 2. Saldo, tarif komersial dan invoice pelanggan tidak terlibat dalam kedua uji tersebut.

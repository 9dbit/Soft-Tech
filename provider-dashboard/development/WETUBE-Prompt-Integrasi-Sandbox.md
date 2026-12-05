# Prompt tim WeTube — pilot UNO LUCK

Hubungkan Game Zone yang sudah ada ke katalog XDPLAY melalui backend WeTube. Adwin memilih **UNO LUCK**, ID katalog **`uno-luck`**, sebagai game pilot. Pakai engine, artwork, dan entri game yang sudah tersedia. Peluncuran menggunakan URL dari SDK. Di runtime native yang diperiksa, entry path adalah `/`. Alamat `xd-play.com/games/uno-luck/play` yang dipakai kartu Game Zone saat ini adalah halaman demo publik.

## Sumber dan ruang lingkup

| Komponen | Acuan |
| --- | --- |
| Kontrak bersama | `wetube-contract-lock.json` dalam paket UNO LUCK. Cocokkan revisi atau digest paket dengan XDPLAY sebelum uji bersama. |
| Core integration | `9dbit/XDPLAY@c5146248a7625b67d5007ab847407872948eddb4`, deployment Railway `b3763a37-4428-446c-8033-eb7946626e31` |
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

## Hasil sandbox bersama pada 5 Desember 2026

Operator eksternal WeTube sudah aktif dalam mode seamless, HMAC v2, mata uang VCOIN berskala 0, dengan grant tunggal `uno-luck`. Identitas operator adalah `op_LzZttj4VdkRsQbox5Urq`. Server adapter mengambil katalog dan OpenAPI memakai kredensial WeTube. Digest OpenAPI sama dengan kontrak yang dikunci.

Wallet sandbox berada dalam proyek Railway WeTube Staging, service `wetube-xdplay-wallet`, dengan volume tersendiri. Callback memakai `https://wetube-xdplay-wallet-staging.up.railway.app/wallet`. Origin kembali yang terdaftar adalah `https://wetube-mobile-ui-staging.up.railway.app`, dengan tujuan `/game`. Kontrol pengisian saldo dan simulasi gangguan melalui HTTP dinonaktifkan. Akun khusus pengujian memiliki saldo awal 1.000 VCOIN.

Adapter menerbitkan launch idempoten. Google Chrome di Mac SPARK membuka UNO LUCK dengan sesi WeTube. Saldo awal 1.000, reserve 25 dan settlement 50 menghasilkan saldo akhir 1.025 VCOIN. Tautan kembali membawa pemain ke Game Zone staging pada tab yang sama. Pembanding backend WeTube mendapatkan satu ronde selesai, dua bukti yang cocok, nol selisih, serta draf 5 VCOIN. Lihat `hosted-round.json` dan `hosted-comparison.json` untuk periode, digest dan kedua referensi. Pengujian memakai kredit virtual dan tarif draf sandbox.

## Pemasangan tombol Game Zone

1. Tinjau [WeTube Web MR !19](https://gitlab.com/pt-drama-kreasi-indonesia/wetube/web/-/merge_requests/19). Source branch menambahkan Main dan Continue melalui endpoint server-side WeTube. Kartu yang sedang tayang di staging masih menuju demo publik.
2. Staging UI saat diperiksa memakai placeholder `https://example.supabase.co` pada `PUBLIC_SUPABASE_URL`. Hubungkan proyek Auth WeTube staging yang sah, kemudian buat akun penonton QA dan verifikasi login. Pada build preview yang dituju, tetapkan `NEXT_PUBLIC_WETUBE_XDPLAY_PILOT=true` dan `WETUBE_XDPLAY_PILOT_SITE_ORIGIN` untuk origin staging yang disetujui. Tetapkan `WETUBE_XDPLAY_PILOT_VIEWER_ID` ke UUID satu akun QA dari Supabase dan simpan `WETUBE_XDPLAY_ADAPTER_TOKEN` sebagai secret server. Token penghubung berpasangan dengan `WETUBE_ADAPTER_TOKEN` pada service adapter. Kunci operator XDPLAY dan secret callback tetap di backend.
3. Build dan pasang preview. Tentukan origin kembali yang sesuai jika preview memakai host lain. Masuk dengan akun QA WeTube di Google Chrome SPARK, klik kartu UNO LUCK, selesaikan satu ronde, kembali dan klik Continue. Catat sesi baru dan bukti jurnal. Uji logout dan expiry pada rilis viewer sebelum membuka akses lebih luas.

## Perubahan yang dapat ditinjau

- [Core XDPLAY](https://github.com/9dbit/XDPLAY/commit/c5146248a7625b67d5007ab847407872948eddb4) untuk onboarding HMAC v2.
- [Adapter dan wallet staging](https://github.com/9dbit/XDPLAY/commit/71c5b688d2f09b7064b880e304e2f379bba46f91) untuk katalog, launch dan pembacaan dasar invoice.
- [WeTube backend MR !15](https://gitlab.com/pt-drama-kreasi-indonesia/wetube/backend/-/merge_requests/15) untuk pembanding jurnal, dan [handoff Game Zone !18](https://gitlab.com/pt-drama-kreasi-indonesia/wetube/web/-/merge_requests/18).

# Fitur yang Ditunda (Parked) — FitPlate AI Frontend

| Fitur | Bagian prompt | Alasan | Pekerjaan backend yang dibutuhkan | Lokasi di UI |
|---|---|---|---|---|
| Prediksi AI, confidence, alternatif | 6 (Step 2) | Model dan endpoint `/predict` belum ada | Latih model, buat `POST /predict`, simpan ke `food_predictions` | Scanner, bagian "Foto & makanan" (sementara pilih manual) |
| Unggah foto ke server / foto di log | 5D, 6 | Belum ada penyimpanan gambar | Supabase Storage + kolom gambar di `food_logs` | Scanner (hanya pratinjau lokal) |
| Kategori makan (sarapan/siang/malam) | 5D, 7 | Tidak ada kolom `meal_type` | Tambah kolom + terima di `POST /food-logs` | Dashboard dan History |
| Grafik tren kalori beberapa hari | 5C | `/summary` hanya satu hari | Endpoint ringkasan rentang tanggal | Dashboard |
| Filter tanggal di server | 7 | `GET /food-logs` hanya punya `limit` | Parameter `from` dan `to` | History (sementara disaring di browser, maks. 100 data) |
| Edit dan hapus catatan | 7 | Endpoint belum ada | `PUT` dan `DELETE /food-logs/{id}` | History (tombol nonaktif) |
| Target otomatis untuk tamu | 10 | `/targets/auto` butuh login | Endpoint hitung target tanpa login | Profile (tamu diminta masuk) |
| Grafik Recharts, ikon Lucide | 2 | Ditunda agar inti cepat jadi | Tidak ada, murni frontend | Dashboard (sementara cincin SVG dan bar CSS) |
| Nilai gizi TKPI resmi | — | Data seed masih estimasi | Isi ulang `food_nutrition` dari TKPI | Seluruh tampilan nutrisi diberi label "estimasi" |

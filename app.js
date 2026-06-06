// ==========================================
// 1. DATA STATIS (SIMULASI BACK-END)
// ==========================================

const jarakKeDepot = { utara: 6, selatan: 9 };

const dataToko = {
    utara: [
        { nama: "Toko Utara 1", jarakDariDepot: 3 },
        { nama: "Toko Utara 2", jarakDariDepot: 5 },
        { nama: "Toko Utara 3", jarakDariDepot: 9 },
    ],
    selatan: [
        { nama: "Toko Selatan 1", jarakDariDepot: 4 },
        { nama: "Toko Selatan 2", jarakDariDepot: 6 },
        { nama: "Toko Selatan 2", jarakDariDepot: 7 }
    ]
};

// SEKARANG: 3 Jenis Truk dengan Batasan Kuota Harian Maksimal
const masterArmada = [
    { id: 'a', jenis: "Truk Ringan (A)", kapasitas: 1000, biaya: 300000, kuotaAwal: 3 },
    { id: 'b', jenis: "Truk Medium (B)", kapasitas: 3000, biaya: 750000, kuotaAwal: 2 },
    { id: 'c', jenis: "Truk Heavy (C)", kapasitas: 7000, biaya: 1500000, kuotaAwal: 2 }
];

// ==========================================
// 2. EVENT LISTENER UTAMA
// ==========================================
document.getElementById('btn-calculate').addEventListener('click', function() {
    
    const inputs = document.querySelectorAll('.shop-input');
    let totalBebanUtara = 0, totalBebanSelatan = 0;
    let listTokoUtara = [], listTokoSelatan = [];

    inputs.forEach(input => {
        const beban = parseInt(input.value) || 0;
        const wilayah = input.getAttribute('data-depot');
        const index = parseInt(input.getAttribute('data-shop-index'));

        if (wilayah === 'utara') {
            totalBebanUtara += beban;
            listTokoUtara.push({ ...dataToko.utara[index], beban: beban });
        } else if (wilayah === 'selatan') {
            totalBebanSelatan += beban;
            listTokoSelatan.push({ ...dataToko.selatan[index], beban: beban });
        }
    });

    // Reset hitungan kuota global yang terpakai untuk hari ini
    let kuotaTerpakai = { a: 0, b: 0, c: 0 };

    // Jalankan Optimasi untuk Sektor Utara & Selatan
    let hasilUtara = optimasiPerWilayah("Utara", totalBebanUtara, listTokoUtara, jarakKeDepot.utara, kuotaTerpakai);
    let hasilSelatan = optimasiPerWilayah("Selatan", totalBebanSelatan, listTokoSelatan, jarakKeDepot.selatan, kuotaTerpakai);

    // Render hasil kalkulasi rute & perbarui sisa kuota truk di tabel depan
    renderHasilKeLayar(hasilUtara, hasilSelatan);
    perbaruiTampilanKuotaTruk(kuotaTerpakai);
});

// ==========================================
// 3. LOGIKA UTAMA (DP BOUNDED + GREEDY)
// ==========================================
function optimasiPerWilayah(namaWilayah, totalBeban, daftarToko, jarakPusatKeDepot, kuotaTerpakaiGlobal) {
    if (totalBeban === 0) {
        return { namaWilayah, armadaTerpilih: [], totalBiaya: 0, statusKapasitas: "Aman" };
    }

    // --- TRIK FLATTERING (Membongkar Kuota Truk yang Tersisa Menjadi Item Satuan) ---
    let poolTrukTersedia = [];
    masterArmada.forEach(truk => {
        let sisaKuotaKu = truk.kuotaAwal - kuotaTerpakaiGlobal[truk.id];
        for (let k = 0; k < sisaKuotaKu; k++) {
            poolTrukTersedia.push({ ...truk });
        }
    });

    // Hitung total seluruh kapasitas truk yang tersisa di garasi
    let totalKapasitasGarasi = poolTrukTersedia.reduce((sum, t) => sum + t.kapasitas, 0);
    
    // Proteksi jika demand melebihi kapasitas seluruh truk yang ada
    let statusKapasitas = "Aman";
    if (totalBeban > totalKapasitasGarasi) {
        statusKapasitas = "OVERLOAD (Kekurangan Armada)";
    }

    // --- TAHAP 1: DYNAMIC PROGRAMMING (0/1 Knapsack untuk Minimum Cost) ---
    let maxCap = totalKapasitasGarasi;
    let dp = new Array(maxCap + 1).fill(Infinity);
    let lacakTruk = new Array(maxCap + 1).fill(null);

    dp[0] = 0;

    // Looping DP: Menerapkan Truk Satu Per Satu secara Sekuensial
    poolTrukTersedia.forEach((truk, indeksTruk) => {
        // Mundur dari belakang agar satu truk fisik tidak terpakai dua kali
        for (let i = maxCap; i >= 0; i--) {
            if (dp[i] !== Infinity) {
                let capBaru = i + truk.kapasitas;
                if (capBaru <= maxCap) {
                    let biayaBaru = dp[i] + truk.biaya;
                    if (biayaBaru < dp[capBaru]) {
                        dp[capBaru] = biayaBaru;
                        lacakTruk[capBaru] = { trukTerpilih: truk, beratSebelumnya: i };
                    }
                }
            }
        }
    });

    // Cari kapasitas ternyaman yang melampaui totalBeban dengan biaya paling murah
    let kapasitasTerpilih = -1;
    let biayaTermurah = Infinity;
    for (let i = totalBeban; i <= maxCap; i++) {
        if (dp[i] < biayaTermurah) {
            biayaTermurah = dp[i];
            kapasitasTerpilih = i;
        }
    }

    // Jika buntu/overload, paksa pakai kapasitas maksimal yang tersisa saja
    if (kapasitasTerpilih === -1) {
        biayaTermurah = dp[maxCap] === Infinity ? 0 : dp[maxCap];
        kapasitasTerpilih = maxCap;
    }

    // Runut balik (Backtracking) untuk mengambil data fisik truk
    let armadaTerpilih = [];
    let capCari = kapasitasTerpilih;
    while (capCari > 0 && lacakTruk[capCari] !== null) {
        let dataLacak = lacakTruk[capCari];
        let t = dataLacak.trukTerpilih;
        
        armadaTerpilih.push({
            id: t.id,
            jenis: t.jenis,
            kapasitasSisa: t.kapasitas,
            totalKapasitas: t.kapasitas,
            biayaDasar: t.biaya,
            muatanToko: []
        });

        // Catat ke kuota global agar tidak dipakai wilayah lain
        kuotaTerpakaiGlobal[t.id]++;
        capCari = dataLacak.beratSebelumnya;
    }

    // --- TAHAP 2: ALGORITMA GREEDY (Bagi Muatan ke Toko) ---
    daftarToko.sort((a, b) => b.jarakDariDepot - a.jarakDariDepot); // Jarak terjauh dulu
    let totalBiayaJalanToko = 0;

    daftarToko.forEach(toko => {
        let sisaBebanToko = toko.beban;
        for (let i = 0; i < armadaTerpilih.length; i++) {
            let truk = armadaTerpilih[i];
            if (truk.kapasitasSisa > 0 && sisaBebanToko > 0) {
                let angkut = Math.min(truk.kapasitasSisa, sisaBebanToko);
                truk.kapasitasSisa -= angkut;
                sisaBebanToko -= angkut;

                truk.muatanToko.push({
                    namaToko: toko.nama,
                    beratAngkut: angkut,
                    jarakKirim: toko.jarakDariDepot
                });
                totalBiayaJalanToko += (toko.jarakDariDepot * 5000); // Rp 5.000/km
            }
        }
    });

    let biayaKeDepot = jarakPusatKeDepot * 10000 * armadaTerpilih.length;
    let totalBiayaAkhir = (biayaTermurah === Infinity ? 0 : biayaTermurah) + totalBiayaJalanToko + biayaKeDepot;

    return { namaWilayah, armadaTerpilih, totalBiaya: totalBiayaAkhir, statusKapasitas };
}

// ==========================================
// 4. MANIPULASI DOM & UPDATE TAMPILAN FRONTEND
// ==========================================
function renderHasilKeLayar(hasilUtara, hasilSelatan) {
    const panel = document.getElementById('output-result-panel');
    panel.innerHTML = "";

    let totalBiayaKombinasi = hasilUtara.totalBiaya + hasilSelatan.totalBiaya;
    let htmlContent = `<h3>Total Estimasi Biaya Hari Ini: <b>Rp ${totalBiayaKombinasi.toLocaleString('id-ID')}</b></h3><hr style="margin:10px 0; border:0; border-top:1px solid #e2e8f0;">`;

    function buatHtmlWilayah(hasil) {
        let warningText = hasil.statusKapasitas !== "Aman" ? `<span style="color:red; font-weight:bold; float:right;">⚠️ ${hasil.statusKapasitas}</span>` : "";
        
        if (hasil.armadaTerpilih.length === 0) {
            return `<p style="color:#7f8c8d; margin-bottom:15px;"><b>• Sektor Wilayah ${hasil.namaWilayah}:</b> Tidak ada pengiriman. ${warningText}</p>`;
        }

        let txt = `<div style="margin-bottom: 20px;">
                    <h4 style="color:#1e3a8a; margin-bottom:5px;">Sektor Wilayah ${hasil.namaWilayah} (Biaya: Rp ${hasil.totalBiaya.toLocaleString('id-ID')}) ${warningText}</h4>`;
        
        hasil.armadaTerpilih.forEach((truk, indeks) => {
            txt += `<div class="route-output-box">
                        <strong>${truk.jenis} #${indeks + 1}</strong> (Kapasitas: ${truk.totalKapasitas} kg / Sisa Luang: ${truk.kapasitasSisa} kg)<br>
                        <ul style="margin: 5px 0 0 15px; padding: 0; font-size:12px;">`;
            truk.muatanToko.forEach(muatan => {
                txt += `<li>${muatan.namaToko} &rarr; Muatan: <b>${muatan.beratAngkut} kg</b></li>`;
            });
            txt += `</ul></div>`;
        });
        txt += `</div>`;
        return txt;
    }

    htmlContent += buatHtmlWilayah(hasilUtara);
    htmlContent += buatHtmlWilayah(hasilSelatan);
    panel.innerHTML = htmlContent;
}

function perbaruiTampilanKuotaTruk(kuotaTerpakai) {
    // Kurangi kuota awal dengan yang sudah terpakai hari ini, lalu tampilkan sisa unitnya ke HTML
    document.getElementById('kuota-a').innerText = (3 - kuotaTerpakai.a) + " Unit Tersisa";
    document.getElementById('kuota-b').innerText = (2 - kuotaTerpakai.b) + " Unit Tersisa";
    document.getElementById('kuota-c').innerText = (2 - kuotaTerpakai.c) + " Unit Tersisa";
}

// ==========================================
// 5. OTOMATISASI GENERATE INPUT DARI DATA JS
// ==========================================
function generateInputTokoKeHTML() {
    const container = document.getElementById('dynamic-inputs-container');
    container.innerHTML = ""; // Bersihkan kontainer awal

    // Ambil semua key wilayah yang ada di dataToko (utara, selatan, dll)
    Object.keys(dataToko).forEach(wilayah => {
        
        // 1. Buat elemen pembungkus section per depot
        let section = document.createElement('div');
        section.className = "depot-section";

        // Tarik data jarak dari objek jarakKeDepot secara dinamis
        let jarakDepot = jarakKeDepot[wilayah]; 
        let namaWilayahKapital = wilayah.charAt(0).toUpperCase() + wilayah.slice(1);

        // 2. Buat judul untuk section depot tersebut
        let title = document.createElement('div');
        title.className = "depot-title";
        title.innerHTML = `Sektor Depot ${namaWilayahKapital} (Jarak ke Pusat: ${jarakDepot} km)`;
        section.appendChild(title);

        // 3. Loop untuk membuat inputan masing-masing toko di wilayah ini
        dataToko[wilayah].forEach((toko, index) => {
            let formGroup = document.createElement('div');
            formGroup.className = "form-group";

            // Set nilai default (misal 1000 kg atau bisa kamu sesuaikan)
            let nilaiDefault = (wilayah === 'utara' && index === 0) ? 800 : 
                               (wilayah === 'utara' && index === 1) ? 1500 :
                               (wilayah === 'selatan' && index === 0) ? 1200 : 2000;

            formGroup.innerHTML = `
                <label>${toko.nama} (Jarak ke Depot: ${toko.jarakDariDepot} km)</label>
                <input type="number" 
                       class="form-control shop-input" 
                       data-depot="${wilayah}" 
                       data-shop-index="${index}" 
                       value="${nilaiDefault}" 
                       min="0">
            `;
            section.appendChild(formGroup);
        });

        // Masukkan seluruh section wilayah ke kontainer utama di HTML
        container.appendChild(section);
    });
}

// Jalankan fungsi ini secara otomatis langsung saat halaman web pertama kali dimuat
document.addEventListener("DOMContentLoaded", generateInputTokoKeHTML);
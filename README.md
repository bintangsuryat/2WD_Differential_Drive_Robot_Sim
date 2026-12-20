<p align="center">
  <img src="public/assets/bean-electronics-logo.png" alt="Logo Lab Bean Electronics" width="280" />
</p>

<h1 align="center">BeanBot 3D — Simulator Robot Differential Drive 2 Roda</h1>

<p align="center">
  Simulator pembelajaran robotika 3D real-time berbasis WebGL (Three.js + React + TypeScript) oleh <strong>Bean Electronics</strong>.<br/>
  Dilengkapi driver motor <strong>L298N</strong>, encoder roda optik, <strong>3x sensor ultrasonik HC-SR04</strong>, mode <strong>Floating Lab</strong>, perencanaan rute <strong>Odometry Waypoint</strong>, serta <strong>Wall Follower dengan Kontrol PID</strong>.
</p>

<p align="center">
  <img src="public/assets/simulator-demo.gif" alt="Cuplikan Demo Simulator BeanBot 3D" width="600" />
</p>

---

## Daftar Isi

1. [Fitur Utama Simulator](#1-fitur-utama-simulator)
2. [Spesifikasi Robot & Kinematika](#2-spesifikasi-robot--kinematika)
3. [Instalasi Node.js & npm (Untuk Pemula)](#3-instalasi-nodejs--npm-untuk-pemula)
4. [Cara Menjalankan Simulator](#4-cara-menjalankan-simulator)
5. [Tutorial Menggunakan Fitur Simulator](#5-tutorial-menggunakan-fitur-simulator)
6. [Struktur Proyek & Pengujian](#6-struktur-proyek--pengujian)

---

## 1. Fitur Utama Simulator

- **Model 3D Perangkat Keras Akurat**
  - **Chasis Acrylic Hitam Satin-Matte 2 Tingkat** dengan potongan ruang roda (*wheel bay*) presisi, 6 *hex standoff* putih, dan permukaan bebas silau agar detail komponen mudah dilihat.
  - **2 Motor DC Gearbox Kuning (TT Motor)** lengkap dengan cakram encoder optik 20-slot di bagian belakang serta **ban karet berulir 3D & velg palang 5 kuning** dengan jarak bebas agar tidak bergesekan dengan chasis.
  - **Driver Motor L298N Dual H-Bridge** (PCB merah, *heatsink* hitam, 3 terminal biru, serta LED indikator arah `IN1–IN4` dan `ENA/ENB` yang menyala sesuai PWM).
  - **2 Ball Caster Depan & Belakang** berbahan baja tekan.
  - **3 Sensor Ultrasonik HC-SR04** di bagian depan (`0°`), serong kiri (`+45°`), dan serong kanan (`-45°`) lengkap dengan visualisasi pancaran gelombang (*raycast beam*).
- **Kontrol Pergerakan Fleksibel**
  - **Virtual Joystick** & kendali langsung keyboard (**`W A S D`** atau tombol **Panah**).
  - **Direct PWM Mode** untuk mengatur kecepatan kiri (`ENA`) dan kanan (`ENB`) secara independen (`-255` s.d. `+255`).
  - **Mode Angle ($\theta$) & Speed** untuk mengarahkan sudut hadap robot dan mengatur persentase kecepatan linear.
- **Mode Ground vs Floating Lab**
  - **Ground Arena**: Simulasi fisika nyata di lantai arena `3m x 3m` lengkap dengan deteksi tabrakan dinding dan rintangan.
  - **Floating Lab (Melayang)**: Robot melayang di udara sebagai media pembelajaran interaktif—menampilkan **arah panah putaran roda**, **vektor kecepatan roda ($v_L, v_R$)**, **vektor kecepatan resultan ($v$)**, serta **busur kecepatan sudut ($\omega$)**.
- **Trajectory, Odometry & Waypoint Obstacle Avoidance**
  - Garis jejak lintasan (*trajectory*) yang dapat di-**Show**, **Hide**, dan **Clear** kapan saja.
  - Penanda **Odometry Ghost Ring** (lingkaran kuning) yang menghitung estimasi posisi dari *ticks* encoder roda dan otomatis tertahan pada dinding arena saat terjadi tumbukan.
  - **Path Planning Waypoints**: Klik langsung lantai 3D (*Pick on Floor* dengan **penanda angka urut `1, 2, 3...`**), masukkan koordinat `(X, Y)`, atau pilih rute preset (*Square*, *Triangle*, *Slalom*) lengkap dengan **penghindaran obstacle otomatis** oleh 3x HC-SR04 selama rute berlangsung.
  - **Toolbar Khusus Waypoint**: Tersedia toolbar cepat di layar utama untuk melakukan **`Undo`** (hapus titik terakhir) dan **`Clear Waypoints`** (hapus seluruh titik) tanpa harus membuka panel *Drive & Kinematics*.
- **Wall Follower dengan Kontrol PID ($K_p, K_i, K_d$)**
  - Mendukung mode **Susur Kanan** (ada obstacle depan $\rightarrow$ belok **KIRI**) dan **Susur Kiri** (ada obstacle depan $\rightarrow$ belok **KANAN**).
  - Pengaturan **Setpoint Jarak Dinding (cm)**, **Setpoint Obstacle Depan (cm)**, serta tuning **PID ($K_p, K_i, K_d$)** agar robot menyusuri dinding dan rintangan tengah arena dengan halus (*smooth*).
- **ViewCube 3D 360° & Panel Responsif Otomatis**
  - **ViewCube 3D** interaktif di kanan atas (mirip Autodesk Inventor): klik sisi **`TOP`**, **`FRONT`**, **`BACK`**, **`LEFT`**, **`RIGHT`**, atau **`BOT`** (otomatis mengaktifkan *Floating Lab* untuk melihat sisi bawah robot), seret kubus untuk memutar **360° ke segala arah**, gunakan **4 panah putar (`▲ ▼ ◀ ▶`)**, tombol **`45°`**, atau tombol **`360°`** untuk putaran otomatis terus-menerus.
  - Panel kontrol & telemetri dapat di-**Pin** maupun di-**Hide**, serta otomatis menyesuaikan tinggi layar browser agar tidak terpotong di laptop maupun desktop berlayar pendek.

---

## 2. Spesifikasi Robot & Kinematika

Simulator menggunakan persamaan kinematika *differential drive* standar:

$$v = \frac{v_R + v_L}{2}, \qquad \omega = \frac{v_R - v_L}{L}$$

- **Jari-jari roda ($r$)**: `0.0325 m` (diameter `65 mm`)
- **Jarak antar roda ($L$)**: `0.148 m` (`14.8 cm`)
- **Resolusi encoder**: `40 ticks / putaran` (cakram 20 slot $\times$ 2 tepi pulsa)
- **Rentang PWM L298N**: `-255` (mundur penuh) hingga `+255` (maju penuh)

---

## 3. Instalasi Node.js & npm (Untuk Pemula)

Sebelum menjalankan simulator di komputer Anda, pastikan **Node.js** (yang sudah menyertakan **npm**) telah terpasang.

### A. Untuk Windows
1. Buka situs resmi Node.js: **[https://nodejs.org](https://nodejs.org)**.
2. Klik tombol unduh versi **LTS (Long Term Support)** (disarankan Node.js v20 atau v22).
3. Buka file `.msi` yang selesai diunduh, lalu klik **Next** terus hingga **Install** dan **Finish** (biarkan opsi bawaan agar *npm* dan *PATH* terpasang otomatis).
4. Buka **Command Prompt (CMD)** atau **PowerShell**, lalu ketik perintah berikut untuk memastikan instalasi berhasil:
   ```bash
   node -v
   npm -v
   ```
   Jika muncul nomor versi (misal `v22.14.0` dan `10.9.2`), maka Node.js & npm sudah siap digunakan.

### B. Untuk macOS
1. Unduh installer `.pkg` versi **LTS** dari **[https://nodejs.org](https://nodejs.org)** dan jalankan hingga selesai, **atau** gunakan Homebrew di Terminal:
   ```bash
   brew install node
   ```
2. Verifikasi di aplikasi **Terminal**:
   ```bash
   node -v
   npm -v
   ```

### C. Untuk Linux (Ubuntu / Debian)
1. Buka **Terminal**, lalu jalankan perintah berikut untuk memasang Node.js LTS dan npm:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt-get install -y nodejs
   ```
2. Periksa hasil instalasi:
   ```bash
   node -v
   npm -v
   ```

---

## 4. Cara Menjalankan Simulator

Setelah Node.js dan npm terpasang, ikuti langkah berikut:

1. **Masuk ke folder proyek simulator** melalui Terminal / CMD / PowerShell:
   ```bash
   cd nama-folder-proyek
   ```
2. **Pasang seluruh dependensi (library)** dengan perintah:
   ```bash
   npm install
   ```
   *(Tunggu hingga proses unduh selesai—cukup dilakukan satu kali di awal).*
3. **Jalankan server simulator**:
   ```bash
   npm run dev
   ```
4. **Buka di browser** (Google Chrome, Edge, atau Firefox):
   Kunjungi alamat **`http://localhost:3000`**

### Perintah Tambahan
- **Build versi produksi**:
  ```bash
  npm run build
  ```
- **Menjalankan unit test kinematika & PID**:
  ```bash
  npx tsx --test src/sim/kinematics.test.ts
  ```

---

## 5. Tutorial Menggunakan Fitur Simulator

### 1. Menggerakkan Robot Manual (Joystick / Keyboard / Direct PWM)
- Di panel kiri **Drive & Kinematics**, pastikan tab **Joystick** aktif.
- Seret lingkaran hijau di joystick ke arah yang diinginkan, **atau** langsung tekan tombol **`W` (Maju)**, **`S` (Mundur)**, **`A` (Belok Kiri)**, **`D` (Belok Kanan)** / tombol **Panah** di keyboard.
- Atur **L298N Max PWM Limit** untuk membatasi kecepatan maksimum motor (`60–255`).
- Klik tombol **`Direct PWM`** jika ingin menguji kontrol terpisah roda kiri (**ENA**) dan roda kanan (**ENB**) secara langsung.

### 2. Mengatur Kecepatan & Sudut Putar ($\theta$)
- Pilih tab **Angle $\theta$**.
- Geser slider **Target Heading ($\theta$)** atau tekan tombol cepat (`-90°`, `0°`, `90°`, `180°`).
- Atur **Linear Speed Throttle** (pilih `0%` jika ingin melihat robot berputar di tempat menuju sudut target, atau `65%` untuk melaju sambil berbelok).

### 3. Belajar Arah Putaran Roda & Vektor (Floating Lab)
- Pada bar atas, klik **`Floating Lab`**.
- Robot akan terangkat melayang di udara. Gerakkan joystick/keyboard atau Direct PWM untuk mengamati:
  - **Busur panah melingkar** di samping tiap roda (Cyan = maju, Oranye = mundur).
  - **Panah vektor kecepatan** ($v_L, v_R$, dan resultan $v$) serta panah rotasi ($\omega$).
- Klik **`Ground`** untuk kembali ke arena lantai.

### 4. Tracking Trajectory, Waypoint Odometry & Penghindaran Obstacle
- Gunakan tombol **`Trajectory`** di bar atas untuk menampilkan/menyembunyikan jejak biru-cyan lintasan robot, dan **`Clear`** untuk menghapus jejak kapan saja.
- Buka tab **Waypoints**:
  1. Klik **`Pick on Floor`** lalu klik beberapa titik di lantai 3D (setiap titik otomatis diberi penanda angka **`1`**, **`2`**, **`3`**, dst.), **atau** masukkan angka `(X, Y)` lalu klik **`Add`**, **atau** pilih jalur cepat **`Square`**, **`Triangle`**, **`Slalom`**.
  2. Klik tombol **`Run Odometry Path`** di bagian bawah panel—robot akan bergerak otonom mengunjungi tiap titik berdasarkan pembacaan *ticks* encoder dan otomatis bermanuver menghindari obstacle jika ada rintangan di depannya.
- **Menghapus Waypoint Cepat**: Gunakan **Toolbar Waypoints** (di bagian bawah tengah layar pada desktop, atau di bawah bar atas pada layar kecil) untuk menekan **`Undo`** (hapus waypoint terakhir) atau **`Clear Waypoints`** (hapus semua waypoint) kapan saja tanpa perlu membuka panel *Drive & Kinematics*.

### 5. Mode Wall Follower + Kontrol PID ($K_p, K_i, K_d$)
- Buka tab **Wall Follow**:
  1. Pilih mode **`Susur Kanan`** (mengikuti dinding/obstacle sebelah kanan, belok **KIRI** saat ada halangan di depan) atau **`Susur Kiri`** (mengikuti dinding sebelah kiri, belok **KANAN** saat ada halangan di depan).
  2. Sesuaikan **Setpoint Jarak Dinding (cm)** dan **Setpoint Obstacle Depan (cm)**.
  3. Atur parameter **PID Controller (`Kp`, `Ki`, `Kd`)**:
     - **`Kp` (Proportional)**: Menentukan seberapa cepat robot merespons selisih jarak terhadap setpoint.
     - **`Ki` (Integral)**: Mengoreksi sisa error posisi saat menyusuri dinding lurus.
     - **`Kd` (Derivative)**: Meredam osilasi/goyangan agar lintasan di sekitar sudut obstacle tetap halus (*smooth*).
     - Klik **`Reset PID`** untuk kembali ke nilai optimal bawaan.

### 6. Mengatur Kamera dengan ViewCube 3D & Mengelola Panel
- Di pojok kanan atas terdapat **ViewCube 3D** yang dapat diputar dari segala sisi:
  - **Klik sisi kubus** (`TOP`, `FRONT`, `BACK`, `LEFT`, `RIGHT`, atau `BOT`) untuk melompat mulus ke sisi tersebut—mengklik **`BOT`** akan otomatis masuk ke mode *Floating Lab* agar Anda bisa melihat bagian bawah robot (*ball caster* & motor).
  - **Drag / geser langsung pada kubus** untuk memutar kamera bebas **360°** ke sisi mana saja.
  - **4 Panah Orbit (`▲`, `▼`, `◀`, `▶`)** di sekeliling kubus: klik untuk memutar bertahap, atau **tekan & tahan** untuk memutar terus secara halus.
  - **Tombol `↶ 45°` / `↷ 45°`** untuk memutar presisi `45°`, tombol **`360°`** untuk mode putar otomatis mengelilingi robot, serta ikon **Rumah (Home)** / **`ISO`** untuk kembali ke sudut awal.
- Klik ikon **Pin** pada header panel kiri/kanan untuk mengunci panel atau melepas pin agar otomatis tersembunyi saat Anda mengklik area 3D, serta ikon **Mata** untuk menyembunyikan panel sepenuhnya.

---

## 6. Struktur Proyek & Pengujian

```text
├── public/
│   └── assets/
│       ├── bean-electronics-logo.png   # Logo Lab Bean Electronics
│       └── simulator-demo.gif          # Cuplikan animasi simulator
├── src/
│   ├── components/
│   │   ├── ControlPanel.tsx            # Panel kendali Drive, Waypoints, Wall Follow & PID
│   │   ├── TelemetryCharts.tsx         # Grafik sinyal PWM, Kecepatan & HC-SR04
│   │   ├── TelemetryPanel.tsx          # Panel pembacaan pose, L298N pins & sensor
│   │   ├── ViewCube.tsx                # ViewCube 3D interaktif ala Autodesk Inventor
│   │   ├── VirtualJoystick.tsx         # Pad joystick sentuh & pointer
│   │   └── WaypointToolbar.tsx         # Toolbar khusus hapus/undo waypoint di layar utama
│   ├── sim/
│   │   ├── kinematics.ts               # Persamaan differential drive, encoder & kolisi
│   │   ├── kinematics.test.ts          # Unit test kinematika, odometry & PID
│   │   ├── sensors.ts                  # Simulasi 3x HC-SR04 & algoritma PID Wall Follower
│   │   └── types.ts                    # Definisi tipe data TypeScript
│   ├── three/
│   │   ├── RobotStage.tsx              # Stage 3D WebGL, fisika loop & sinkronisasi ViewCube
│   │   ├── buildRobotModel.ts          # Model 3D chasis, motor TT, roda 5-palang, L298N & HC-SR04
│   │   └── textures.ts                 # Tekstur prosedural ban, encoder & grid arena
│   └── App.tsx                         # Integrasi antarmuka utama
└── README.md
```

---

<p align="center">
  Dikembangkan untuk pembelajaran robotika oleh <strong>Bean Electronics</strong>
</p>

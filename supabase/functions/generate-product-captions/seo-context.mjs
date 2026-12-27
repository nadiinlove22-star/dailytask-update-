const normalize = (value) => String(value ?? "")
  .toLocaleLowerCase("id")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ")
  .trim()
  .replace(/\s+/g, " ");

const has = (text, pattern) => pattern.test(text);

export function inferProductSeoContext(productName, description = "") {
  const text = normalize(String(productName ?? "") + " " + String(description ?? ""));

  if (has(text, /\b(freehub|hub sepeda|mtb|roadbike|road bike|drivetrain sepeda|gear sepeda|sprocket sepeda)\b/)) {
    const hashtags = ["#FreehubSepeda", "#KomponenSepeda", "#SparepartSepeda", "#Bersepeda", "#Gowes"];
    if (has(text, /\bmtb\b/)) hashtags[4] = "#SepedaMTB";
    else if (has(text, /\b(roadbike|road bike)\b/)) hashtags[4] = "#Roadbike";
    return {
      category: "komponen sepeda",
      phrases: [
        "freehub sepeda, komponen roda belakang",
        "sparepart sepeda, servis dan perawatan sepeda",
        "komponen sepeda untuk kebutuhan gowes"
      ],
      hashtags
    };
  }

  if (has(text, /\b(tekiro|perkakas|tools bengkel|toolset|socket|ratchet|obeng|screwdriver|tang|kunci pas|kunci ring|kunci sok|torque wrench|bor tangan|hand tool|precision tool|alat presisi)\b/)) {
    const hashtags = ["#Tekiro", "#Perkakas", "#ToolsBengkel", "#PeralatanBengkel", "#Bengkel"];
    if (has(text, /\b(motor|motorcycle)\b/)) hashtags[4] = "#BengkelMotor";
    else if (has(text, /\b(mobil|automotive|car)\b/)) hashtags[4] = "#BengkelMobil";
    return {
      category: "perkakas dan peralatan kerja",
      phrases: [
        "perkakas Tekiro, peralatan bengkel",
        "tools bengkel, kebutuhan servis dan perawatan",
        "alat kerja mekanik, perlengkapan workshop"
      ],
      hashtags
    };
  }

  if (has(text, /\b(reel pancing|joran|alat pancing|kail|umpan pancing|senar pancing|mancing)\b/)) {
    return {
      category: "peralatan memancing",
      phrases: ["peralatan memancing, perlengkapan mancing", "alat pancing untuk kebutuhan memancing", "perlengkapan pemancing dan aktivitas mancing"],
      hashtags: ["#AlatPancing", "#PeralatanMancing", "#HobiMancing", "#Pemancing", "#Mancing"]
    };
  }

  if (has(text, /\b(blender|wajan|panci|pisau dapur|spatula|alat masak|peralatan dapur|air fryer)\b/)) {
    return {
      category: "peralatan dapur",
      phrases: ["peralatan dapur, perlengkapan memasak", "alat masak untuk kebutuhan dapur", "perlengkapan memasak harian"],
      hashtags: ["#PeralatanDapur", "#AlatMasak", "#PerlengkapanDapur", "#Memasak", "#DapurRumah"]
    };
  }

  if (has(text, /\b(skincare|serum wajah|sunscreen|pelembap|moisturizer|facial wash|lipstik|makeup|kosmetik)\b/)) {
    return {
      category: "perawatan dan kecantikan",
      phrases: ["produk perawatan wajah, skincare harian", "perlengkapan skincare dan perawatan diri", "produk kecantikan untuk rutinitas perawatan"],
      hashtags: ["#Skincare", "#PerawatanWajah", "#ProdukKecantikan", "#BeautyRoutine", "#PerawatanDiri"]
    };
  }

  if (has(text, /\b(charger|kabel data|powerbank|earphone|headset|keyboard|mouse wireless|adapter|aksesoris hp|case hp)\b/)) {
    return {
      category: "aksesori elektronik",
      phrases: ["aksesori elektronik, perlengkapan gadget", "aksesoris HP dan kebutuhan perangkat", "perlengkapan gadget untuk penggunaan harian"],
      hashtags: ["#AksesorisHP", "#AksesorisGadget", "#PerlengkapanGadget", "#Elektronik", "#Gadget"]
    };
  }

  if (has(text, /\b(sepatu|sandal|kaos|kemeja|celana|jaket|hijab|tas wanita|tas pria|pakaian)\b/)) {
    return {
      category: "fashion dan pakaian",
      phrases: ["produk fashion, perlengkapan berpakaian", "pakaian dan aksesori untuk penggunaan harian", "pilihan fashion sesuai jenis produk"],
      hashtags: ["#FashionIndonesia", "#OutfitHarian", "#ProdukFashion", "#StyleHarian", "#Pakaian"]
    };
  }

  if (has(text, /\b(kucing|anjing|makanan kucing|pasir kucing|pet food|hewan peliharaan)\b/)) {
    return {
      category: "kebutuhan hewan peliharaan",
      phrases: ["perlengkapan hewan peliharaan", "kebutuhan perawatan kucing dan anjing", "produk untuk kebutuhan pet"],
      hashtags: ["#PetShop", "#KucingIndonesia", "#AnjingIndonesia", "#HewanPeliharaan", "#PerlengkapanPet"]
    };
  }

  return { category: "", phrases: [], hashtags: [] };
}

export function makeContextCaption(value, productName, description, variationIndex = 0) {
  const body = String(value ?? "").replace(/\s+/g, " ").trim();
  const name = String(productName ?? "").replace(/\s+/g, " ").trim();
  const context = inferProductSeoContext(productName, description);
  const phrase = context.phrases[variationIndex % Math.max(1, context.phrases.length)] || "";
  if (!phrase || normalize(body).includes(normalize(phrase))) return body;
  if (name && normalize(body).startsWith(normalize(name))) {
    const rest = body.slice(name.length).replace(/^[\\s,;:—-]+/, "").trim();
    return [name, phrase, rest].filter(Boolean).join(", ");
  }
  return [name, phrase, body].filter(Boolean).join(", ");
}

export function makeContextHashtags(productName, description = "") {
  return inferProductSeoContext(productName, description).hashtags.slice(0, 5);
}

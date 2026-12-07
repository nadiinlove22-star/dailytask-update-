import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const requiredTags = ["#ViralDiShopeeVideo", "#RacunShopee", "#DiskonRacunShopee"];
const clean = (v: unknown, max: number) => String(v === null || v === undefined ? "" : v).replace(/\u0000/g, "").trim().slice(0, max);

function parseJson(raw: string) {
  const cleaned = raw.trim().replace(/^\x60{3}(json)?\s*/i, "").replace(/\s*\x60{3}$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Gemini tidak mengembalikan JSON valid.");
  return JSON.parse(cleaned.slice(start, end + 1));
}
const riskyClaims = /\b(terbaik|termurah|paling murah|nomor\s*(satu|1)|no\.?\s*1|dijamin|100\s*%|pasti berhasil|pasti ampuh|ampuh|terbukti|viral|paling laris|best seller|terlaris|stok terbatas|tinggal sedikit|promo hari ini|diskon terbesar|original|ori|resmi|sembuh|menyembuhkan|mengobati|tanpa efek samping|aman untuk semua|cocok untuk semua|hasil instan|permanen)\b/i;
function removeUnsupportedClaims(value: string) {
  const sentences = value.split(/(?<=[.!?])\s+|\n+/);
  return sentences.filter((sentence) => !riskyClaims.test(sentence)).join(" ").replace(/\s+/g, " ").trim();
}
function safeShopee(value: unknown) {
  const original = clean(value, 1200);
  const tags = (original.match(/#[A-Za-z0-9_\u00C0-\u024F]+/g) || []).filter((tag: string) =>
    !/shopee|tik[ -]?tok/i.test(tag) && !riskyClaims.test(tag) &&
    !requiredTags.some((required) => required.toLowerCase() === tag.toLowerCase())
  );
  let body = removeUnsupportedClaims(original.replace(/#[A-Za-z0-9_\u00C0-\u024F]+/g, " "))
    .replace(/shopee/gi, "").replace(/tik[ -]?tok/gi, "").trim();
  if (!body) body = "Temukan fungsi dan detail produk ini sesuai kebutuhanmu.";
  const extras = Array.from(new Set(tags)).slice(0, 2);
  const suffix = " " + requiredTags.concat(extras).join(" ");
  const maxBody = Math.max(0, 150 - suffix.length);
  if (body.length > maxBody) body = body.slice(0, maxBody).replace(/\s+\S*$/, "").trim();
  return (body + suffix).trim().slice(0, 150);
}
function makeTikTokHashtag(value: unknown) {
  const words = clean(value, 100)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim().split(/\s+/)
    .filter((word) => word && !/^(dan|atau|untuk|dengan|yang|dari|di|ke|the|and|for)$/i.test(word));
  if (!words.length) return "";
  const tag = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  return tag.length >= 3 ? "#" + tag : "";
}
function safeTikTok(value: unknown, productName: string, keywords: unknown) {
  const original = clean(value, 1200);
  const generatedTags = (original.match(/#[\p{L}\p{N}_]+/gu) || [])
    .filter((tag) => !/shopee/i.test(tag) && !riskyClaims.test(tag));
  let body = original
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/shopee/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  body = removeUnsupportedClaims(body) || (clean(productName, 100) + " untuk kebutuhan penggunaan sehari-hari. Cek detail fitur sebelum memilih.");
  const candidates = [
    ...generatedTags,
    makeTikTokHashtag(productName),
    ...(Array.isArray(keywords) ? keywords.map(makeTikTokHashtag) : []),
    "#TipsProduk",
    "#RekomendasiProduk"
  ];
  const tags: string[] = [];
  for (const candidate of candidates) {
    const tag = String(candidate || "").trim();
    if (!tag || !/^#[\p{L}\p{N}_]+$/u.test(tag) || /shopee/i.test(tag) || riskyClaims.test(tag)) continue;
    if (!tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    if (tags.length === 5) break;
  }
  return (body + " " + tags.slice(0, 5).join(" ")).trim();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Gunakan POST." }, 405);
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ ok: false, errorCode: "GEMINI_API_KEY_MISSING", error: "Secret GEMINI_API_KEY tidak tersedia di Supabase." }, 200);
  try {
    const body = await req.json();
    const productName = clean(body.productName, 120);
    const description = clean(body.description, 1800);
    if (!productName) return json({ ok: false, errorCode: "PRODUCT_NAME_REQUIRED", error: "Nama produk wajib diisi." }, 200);
    if (description.length < 12) return json({ ok: false, errorCode: "DESCRIPTION_TOO_SHORT", error: "Deskripsi produk minimal 12 karakter." }, 200);

    const prompt = [
      "Kamu adalah analis senior SEO e-commerce Indonesia dan ahli strategi konten affiliate. Lakukan analisis mendalam menggunakan kemampuan penalaran dan pengetahuan model, tanpa mengaku melakukan pencarian web langsung. Bedah nama dan deskripsi produk: identifikasi kategori utama dan turunannya, fungsi, atribut yang benar-benar disebut, kebutuhan dan masalah calon pembeli, konteks pemakaian, sinonim, variasi istilah sehari-hari, long-tail keyword, serta frasa dengan niat beli. Petakan perjalanan pencarian dari masalah -> solusi -> jenis produk -> atribut produk -> keputusan membeli. Nilai setiap keyword secara kualitatif berdasarkan relevansi terhadap produk, kekhususan, kecocokan maksud pencarian, dan potensi niat beli; jangan mengarang angka volume, tren terkini, ranking, atau popularitas. Pilih keyword yang paling tepat, bukan sekadar yang paling umum. Pisahkan fakta dari deskripsi pengguna dan inferensi SEO model. Jangan menyalin caption pesaing atau menambahkan spesifikasi yang tidak didukung deskripsi.",
      "NAMA PRODUK (juga judul produk Shopee, jangan buat judul baru): " + productName,
      "DESKRIPSI PRODUK: " + description,
      "Analisis keyword TikTok dan Shopee secara TERPISAH karena perilaku pencarian dan konteks kontennya berbeda. Untuk setiap platform, pilih keyword utama, keyword pendukung, long-tail keyword, sinonim, dan frasa niat beli yang paling relevan. Pertimbangkan bahasa yang benar-benar mungkin diketik atau diucapkan calon pembeli Indonesia. Hindari keyword terlalu luas, repetisi, keyword stuffing, serta keyword yang tidak cocok dengan produk. Urutkan keyword berdasarkan prioritas strategis dan jelaskan alasan pemilihannya secara ringkas. Ini adalah estimasi SEO kualitatif berbasis pengetahuan model, bukan data volume atau tren real-time.",
      "JANGAN OVERCLAIM: dilarang memakai klaim absolut atau komparatif seperti terbaik, termurah, paling murah, nomor 1, paling laris, terlaris, best seller, paling ampuh, dijamin, pasti berhasil, 100%, hasil instan, atau permanen. Jangan mengklaim original/ori/resmi, aman, menyembuhkan, mengobati, bebas efek samping, stok terbatas, promo/diskon tertentu, rating, jumlah pembeli, atau garansi kecuali benar-benar tertulis dalam deskripsi yang diberikan. Jangan membuat testimoni, pengalaman pribadi, perbandingan kompetitor, sertifikasi, hasil pemakaian, atau spesifikasi yang tidak disediakan. Hindari janji hasil dan kelangkaan palsu. Jika fakta tidak tersedia, gunakan bahasa netral, jelaskan fitur yang disebutkan, dan ajak pembeli memeriksa detail produk. Jangan menyimpulkan produk paling murah/terbaik hanya dari harga atau nama.",
      "Deskripsi pengguna adalah satu-satunya sumber fakta spesifik produk. Pengetahuan model boleh digunakan untuk memahami kategori, bahasa pembeli, konteks penggunaan, dan pola SEO umum, tetapi jangan menganggapnya sebagai verifikasi spesifikasi produk atau data tren terkini. Jangan mengaku membaca ulasan, melihat marketplace, melakukan pencarian web, atau mengakses data internal TikTok/Shopee. Jika suatu atribut tidak tersedia, jangan menambahkannya; gunakan keyword kategori/fungsi yang aman dan tandai keterbatasan analisis.",
      "SHOPEE: tepat 3 variasi caption + hashtag. Setiap variasi maksimal 150 karakter TOTAL termasuk spasi dan hashtag. Wajib ada #ViralDiShopeeVideo #RacunShopee #DiskonRacunShopee pada setiap variasi. Maksimal 2 hashtag tambahan yang relevan, jadi maksimal 5 hashtag total. Dilarang ada kata TikTok atau unsur TikTok. Nama produk sudah menjadi judul produk Shopee, jangan buat judul baru. PENTING: bagian kalimat caption di luar hashtag harus berupa kalimat promosi informatif yang utuh dan menjelaskan produk, bukan hanya judul/deretan keyword, pertanyaan kosong, atau CTA generik seperti 'cek detail produk'. Buat 3 sudut berbeda: (1) keyword kategori/jenis produk + fungsi utama; (2) kebutuhan atau masalah pembeli + relevansi fungsi produk tanpa menjanjikan hasil; (3) fitur/atribut nyata dari deskripsi + konteks penggunaan. Sebut kategori/fungsi secara natural, lalu manfaat hanya jika dapat disimpulkan langsung dari fungsi yang disebut. Karena batas 150 karakter termasuk hashtag wajib, prioritaskan satu pesan produk yang jelas daripada menjejalkan keyword. Sisakan ruang untuk kalimat bermakna sebelum maksimal 2 hashtag tambahan. Jangan mengulang nama produk panjang-panjang karena judul sudah tampil terpisah.",
      "TIKTOK: tepat 3 variasi caption, masing-masing WAJIB diakhiri 3 sampai 5 hashtag yang relevan dengan produk dan isi caption. Hashtag harus berupa kata kunci pencarian yang spesifik, bukan hashtag kosong atau sekadar hiasan. Gunakan nama produk dan keyword TikTok sebagai dasar jika perlu. Dilarang ada kata Shopee atau unsur Shopee, termasuk hashtag yang mengandung Shopee. Natural untuk video affiliate. Setiap variasi wajib memiliki minimal satu kalimat isi yang informatif dan utuh tentang kategori/fungsi/kebutuhan/fitur yang didukung deskripsi, sebelum hashtag. Dilarang menghasilkan CTA generik saja atau caption yang isinya hanya hashtag. Hindari klaim berlebihan dan testimoni rekaan.",
      "Untuk TIKTOK, utamakan frasa kata kunci utama di awal caption secara natural. Buat 3 pendekatan berbeda: pencarian produk/fungsi, masalah-solusi, dan fitur/penggunaan. Untuk SHOPEE, utamakan nama kategori, fungsi/manfaat, atribut yang benar-benar ada pada deskripsi, serta frasa niat beli. Variasikan struktur kalimat dan sudut komunikasi; jangan hanya mengganti satu-dua kata. Pastikan caption tetap enak dibaca manusia, bukan daftar keyword. Jangan menulis klaim 'lolos uji', 'teruji', 'menjaga battery health', 'aman untuk kesehatan baterai', sertifikasi, atau hasil pengujian kecuali deskripsi produk secara eksplisit menyediakan bukti tersebut.\n      Kembalikan HANYA JSON valid tanpa markdown dengan struktur:",
      '{"shopee":["variasi 1","variasi 2","variasi 3"],"tiktok":["variasi 1","variasi 2","variasi 3"],"researchSummary":"ringkasan analisis produk, maksud pencarian, alasan pemilihan keyword, dan batasan data real-time","keywords":{"shopee":["keyword prioritas 1"],"tiktok":["keyword prioritas 1"]}}',
      "Pastikan tiap variasi berbeda secara nyata, natural, tidak clickbait menyesatkan, tidak memaksa, tidak mengandung klaim absolut, dan hanya menyebut fakta yang benar-benar ada dalam deskripsi.",
      "Bahasa Indonesia."
    ].join("\n");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);
    let response: Response;
    try {
      response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json", "Api-Revision": "2026-05-20" },
        body: JSON.stringify({ model: "gemini-3.5-flash-lite", input: prompt }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = clean(payload.error && payload.error.message, 260);
      const message = response.status === 429 ? "Permintaan Gemini ditolak karena batas penggunaan atau kapasitas sementara. Detail tersedia di bawah."
        : (response.status === 401 || response.status === 403) ? "Kunci Gemini tidak valid atau tidak memiliki izin API."
        : "Gemini gagal membuat caption (HTTP " + response.status + ").";
      return json({ ok: false, errorCode: response.status === 429 ? "GEMINI_RATE_LIMIT" : "GEMINI_API_ERROR", error: message, detail, providerStatus: response.status }, 200);
    }

    const textParts: string[] = [];
    const steps = Array.isArray(payload.steps) ? payload.steps : [];
    for (const step of steps) {
      if (step && step.type === "model_output") {
        const parts = Array.isArray(step.content) ? step.content : [];
        for (const part of parts) {
          if (part && part.type === "text" && typeof part.text === "string") textParts.push(part.text);
        }
      }
    }
    const raw = textParts.join("\n").trim() || clean(payload.output_text, 12000);
    if (!raw) return json({ ok: false, errorCode: "GEMINI_EMPTY_RESULT", error: "Gemini tidak mengembalikan hasil." }, 200);
    const parsed = parseJson(raw);
    const shopee = Array.isArray(parsed.shopee) ? parsed.shopee.slice(0, 3).map(safeShopee) : [];
    const tiktok = Array.isArray(parsed.tiktok) ? parsed.tiktok.slice(0, 3).map((value: unknown) => safeTikTok(value, productName, parsed.keywords && parsed.keywords.tiktok)) : [];
    if (shopee.length !== 3 || tiktok.length !== 3 || shopee.some((v: string) => !v) || tiktok.some((v: string) => !v)) {
      return json({ ok: false, errorCode: "GEMINI_INCOMPLETE_RESULT", error: "Hasil Gemini belum lengkap untuk tiga variasi tiap platform. Coba lagi." }, 200);
    }
    return json({
      ok: true,
      data: {
        shopee, tiktok,
        researchSummary: clean(parsed.researchSummary, 900),
        keywords: {
          shopee: Array.isArray(parsed.keywords && parsed.keywords.shopee) ? parsed.keywords.shopee.map((v: unknown) => clean(v, 60)).filter(Boolean).slice(0, 8) : [],
          tiktok: Array.isArray(parsed.keywords && parsed.keywords.tiktok) ? parsed.keywords.tiktok.map((v: unknown) => clean(v, 60)).filter(Boolean).slice(0, 8) : []
        },
        sources: [],
        researchQueries: []
      },
      provider: "google-gemini", model: "gemini-3.5-flash-lite", grounded: false,
      researchMode: "model_knowledge_and_product_analysis",
      notice: "Analisis menggunakan deskripsi produk dan pengetahuan model. Tidak melakukan pencarian web langsung dan tidak memiliki data volume atau tren real-time TikTok/Shopee."
    });
  } catch (error) {
    const message = error && error.name === "AbortError" ? "Riset Gemini terlalu lama. Coba deskripsi lebih ringkas." : "Gagal memproses riset Gemini. Periksa koneksi lalu coba lagi.";
    return json({ ok: false, errorCode: "EDGE_FUNCTION_EXCEPTION", error: message, detail: clean(error, 220) }, 200);
  }
});
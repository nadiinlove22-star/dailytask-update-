import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { inferProductSeoContext, makeContextCaption, makeContextHashtags } from "./seo-context.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const shopeeReferenceTags = ["#ViralDiShopeeVideo", "#RacunShopee", "#DiskonRacunShopee", "#GakNyeselBelini", "#SpillBawaBerkah", "#Diskon50Persen", "#PromoNonStop", "#ShopeeCOD", "#GratisOngkirRPO", "#SpillRacunShopee"];
const clean = (v: unknown, max: number) => String(v === null || v === undefined ? "" : v).replace(/\u0000/g, "").trim().slice(0, max);
function productNamePhrase(value: string) {
  const name = clean(value, 120).replace(/\s+/g, " ").trim();
  if (name.length <= 48) return name;
  return name.split(/\s+/).slice(0, 4).join(" ");
}
function normalizeForMatch(value: string) {
  return value.toLocaleLowerCase("id").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}
function containsProductName(value: string, productName: string) {
  const phrase = normalizeForMatch(productNamePhrase(productName));
  return !!phrase && normalizeForMatch(value).includes(phrase);
}

function meaningfullyDistinct(items: string[], productName: string) {
  if (items.length !== 3) return false;
  const ignored = new Set(["dan", "atau", "untuk", "dengan", "yang", "dari", "pada", "dalam", "oleh", "sebagai", "ini", "itu", "agar", "bisa", "lebih", "sesuai", "kebutuhan"]);
  const nameTokens = new Set(normalizeForMatch(productName).split(" "));
  const tokenSets = items.map((item) => {
    const body = item.split(/\\s+#/)[0];
    return new Set(normalizeForMatch(body).split(" ").filter((token) => token.length > 2 && !ignored.has(token) && !nameTokens.has(token)));
  });
  for (let i = 0; i < tokenSets.length; i++) {
    for (let j = i + 1; j < tokenSets.length; j++) {
      const a = tokenSets[i], b = tokenSets[j];
      const union = new Set([...a, ...b]);
      const intersection = [...a].filter((token) => b.has(token)).length;
      const similarity = union.size ? intersection / union.size : 1;
      const uniqueA = [...a].filter((token) => !b.has(token)).length;
      const uniqueB = [...b].filter((token) => !a.has(token)).length;
      if (similarity > 0.78 || uniqueA < 2 || uniqueB < 2) return false;
    }
  }
  return true;
}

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
function makeShopeeProductHashtag(productName: string) {
  const words = clean(productName, 120)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim().split(/\s+/)
    .filter(Boolean);
  let selected = "";
  for (const word of words) {
    if ((selected + word).length > 22) break;
    selected += word;
  }
  if (!selected && words.length) selected = words[0].slice(0, 22);
  return selected ? "#" + selected : "";
}
function truncateAtWord(value: string, maxLength: number) {
  if (value.length <= maxLength) return value.trim();
  const clipped = value.slice(0, Math.max(0, maxLength + 1));
  const boundary = clipped.lastIndexOf(" ");
  return (boundary > 0 ? clipped.slice(0, boundary) : clipped.slice(0, maxLength)).trim().replace(/[,:;\-]+$/, "");
}
function referenceTagOffset(productName: string) {
  const normalized = normalizeForMatch(productName);
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  return hash % shopeeReferenceTags.length;
}
function hasForeignPlatformTerm(value: string, forbidden: "shopee" | "tiktok") {
  const normalized = normalizeForMatch(value);
  return forbidden === "shopee" ? /\bshopee\b/.test(normalized) : /\btik\s*tok\b/.test(normalized);
}
function safeShopee(value: unknown, productName: string, variationIndex: number, keywords: unknown, description: string) {
  const original = clean(value, 1200);
  const generatedTags = original.match(/#[\p{L}\p{N}_]+/gu) || [];
  let body = removeUnsupportedClaims(original.replace(/#[\p{L}\p{N}_]+/gu, " "))
    .replace(/shopee/gi, "").replace(/tik[ -]?tok/gi, "").replace(/\s+/g, " ").trim();
  const productPhrase = productNamePhrase(productName);
  const context = inferProductSeoContext(productName, description);
  const contextPhrase = context.phrases[variationIndex % Math.max(1, context.phrases.length)] || "";
  const minimumBodyLength = productPhrase.length + (contextPhrase ? contextPhrase.length + 2 : 0);
  if (!containsProductName(body, productName)) body = productPhrase + (body ? ", " + body : "");
  body = makeContextCaption(body, productName, description, variationIndex).replace(/[.!?]+$/, "").trim();

  // Semua 10 hashtag referensi Shopee tetap menjadi pool resmi.
  // Putar dua referensi per variasi agar daftar lengkap terpakai lintas variasi dan generasi.
  const referenceTags = [
    shopeeReferenceTags[(referenceTagOffset(productName) + variationIndex * 2) % shopeeReferenceTags.length],
    shopeeReferenceTags[(referenceTagOffset(productName) + variationIndex * 2 + 1) % shopeeReferenceTags.length]
  ];
  const productCandidates = [
    ...makeContextHashtags(productName, description).slice(0, 2),
    ...(Array.isArray(keywords) ? keywords.map(makeTikTokHashtag) : []),
    ...generatedTags,
    makeShopeeProductHashtag(productName)
  ];
  const selectedTags: string[] = [];
  const addTag = (candidate: unknown) => {
    const tag = String(candidate || "").trim();
    const isApprovedShopeeReference = shopeeReferenceTags.some((allowed) => allowed.toLowerCase() === tag.toLowerCase());
    if (!tag || tag.length > 22 || !/^#[\p{L}\p{N}_]+$/u.test(tag) || (/shopee/i.test(tag) && !isApprovedShopeeReference) || /tik[\s-]?tok/i.test(tag) || (!isApprovedShopeeReference && riskyClaims.test(tag))) return;
    if (selectedTags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) return;
    const nextLength = selectedTags.join(" ").length + (selectedTags.length ? 1 : 0) + tag.length;
    if (minimumBodyLength + 1 + nextLength > 150) return;
    selectedTags.push(tag);
  };
  for (const candidate of productCandidates) {
    if (selectedTags.length >= 3) break;
    addTag(candidate);
  }
  for (const candidate of referenceTags) addTag(candidate);
  for (const candidate of productCandidates) {
    if (selectedTags.length >= 5) break;
    addTag(candidate);
  }

  const hashtagText = selectedTags.join(" ");
  const bodyLimit = Math.max(minimumBodyLength, 150 - (hashtagText ? hashtagText.length + 1 : 0));
  body = truncateAtWord(body, bodyLimit);
  if (!containsProductName(body, productName)) body = truncateAtWord(productPhrase, bodyLimit);
  return (body + (hashtagText ? " " + hashtagText : "")).trim();
}

function makeTikTokHashtag(value: unknown) {
  const words = clean(value, 100)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim().split(/\s+/)
    .filter((word) => word && !/^(dan|atau|untuk|dengan|yang|dari|di|ke|the|and|for|produk)$/i.test(word));
  if (!words.length) return "";
  let tag = "";
  for (const word of words) {
    const next = tag + word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    if (next.length > 22) break;
    tag = next;
  }
  return tag.length >= 3 ? "#" + tag : "";
}
function safeTikTok(value: unknown, productName: string, keywords: unknown, description: string, variationIndex: number) {
  const original = clean(value, 1200);
  const generatedTags = (original.match(/#[\p{L}\p{N}_]+/gu) || [])
    .filter((tag) => tag.length <= 22 && !/shopee/i.test(tag) && !riskyClaims.test(tag));
  let body = original
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/shopee/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  body = removeUnsupportedClaims(body) || productNamePhrase(productName);
  if (!containsProductName(body, productName)) body = productNamePhrase(productName) + " — " + body;
  body = makeContextCaption(body, productName, description, variationIndex);
  if (!/[.!?]$/.test(body)) body += ".";

  const candidates = [
    ...makeContextHashtags(productName, description),
    ...(Array.isArray(keywords) ? keywords.map(makeTikTokHashtag) : []),
    ...generatedTags,
    makeTikTokHashtag(productName)
  ];
  const tags: string[] = [];
  for (const candidate of candidates) {
    const tag = String(candidate || "").trim();
    if (!tag || tag.length > 22 || !/^#[\p{L}\p{N}_]+$/u.test(tag) || /shopee/i.test(tag) || riskyClaims.test(tag)) continue;
    if (!tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    if (tags.length === 5) break;
  }
  return (body + " " + tags.join(" ")).trim();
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
      "ANALISIS KATEGORI DINAMIS WAJIB: Jangan bergantung pada daftar kategori contoh atau merek yang sudah dikenal. Tentukan kategori dari makna gabungan nama dan deskripsi. Jika produk belum dikenal, uraikan kata inti, komponen, fungsi, cara kerja yang disebut, siapa pemakainya, situasi penggunaan, dan barang terkait yang logis. Bedakan produk utama dari aksesori/komponen. Jika kategori belum pasti, pilih kategori paling aman dan turunkan spesifisitas; jangan memaksakan konteks bengkel, sepeda, otomotif, dapur, atau kategori lain. Jangan mengubah merek/seri menjadi kategori barang.",
      "PETA KEYWORD WAJIB: Buat kelompok kategori/jenis barang, fungsi/pekerjaan, pengguna/konteks, masalah/kebutuhan, atribut/komponen terverifikasi, sinonim bahasa sehari-hari, dan niat beli. Nilai setiap keyword: apakah orang yang mengetik frasa itu memang sedang mencari produk ini? Buang yang hanya berhubungan longgar, terlalu luas, repetitif, atau berdasarkan asumsi. Prioritaskan relevansi faktual, maksud pencarian, kekhususan, lalu bahasa alami Indonesia. Hashtag utama harus kategori/fungsi/audiens; jangan jadikan material, ukuran, warna, nomor seri, atau jargon teknis sebagai hashtag utama kecuali memang istilah pencarian produk.",
      "KONTRAK VARIASI WAJIB DAN TIDAK BOLEH DILANGGAR: Untuk SETIAP platform, tulis tiga badan caption yang berbeda secara isi. Variasi 1 = kata kunci kategori/jenis barang + fungsi inti. Variasi 2 = kebutuhan atau situasi pemakaian yang berbeda + hubungan produk dengan kebutuhan itu. Variasi 3 = fitur, komponen, konektor, bentuk, atau cara penggunaan spesifik yang benar-benar disebut dalam deskripsi; bila tidak ada, gunakan sinonim kategori atau maksud pencarian pembeli yang berbeda, bukan mengarang fitur. Sebelum final, bandingkan ketiganya: jangan memakai frasa utama yang sama, jangan hanya menukar urutan kata/hashtag, dan setiap pasangan harus memiliki minimal dua keyword isi yang berbeda. Nama produk tetap boleh berulang karena wajib. Hashtag saja tidak dihitung sebagai pembeda. Jika deskripsi tidak cukup untuk membedakan fitur, variasi 3 harus memakai sudut pencarian kategori/fungsi yang lebih spesifik dan aman.",
      "MODE DEEP THINK + DEEPSEARCH TERBATAS (WAJIB, satu kali pemanggilan model): Sebelum menulis output, lakukan beberapa tahap analisis secara internal. TAHAP 1 — EKSTRAKSI: pisahkan fakta eksplisit dari nama/deskripsi produk, atribut yang belum diketahui, kategori, fungsi, komponen, dan konteks penggunaan. TAHAP 2 — PETA PENCARIAN: simulasikan cara calon pembeli Indonesia mencari produk dari masalah/kebutuhan, nama kategori, nama jenis barang, fungsi, fitur, sinonim, istilah sehari-hari, sampai frasa niat beli. Buat kandidat keyword TikTok dan Shopee secara terpisah. TAHAP 3 — PENILAIAN: bandingkan kandidat berdasarkan relevansi produk, kekhususan, kesesuaian maksud pencarian, bahasa yang lazim digunakan, dan potensi niat beli; singkirkan keyword umum, ambigu, berulang, atau tidak didukung. TAHAP 4 — PENYUSUNAN: pilih keyword prioritas dan susun tiga variasi dengan fokus pencarian berbeda, bukan sekadar parafrasa. TAHAP 5 — AUDIT: periksa nama produk muncul di badan setiap caption, fakta tidak dikarang, tidak ada klaim terlarang, pemisahan platform benar, batas karakter/hashtag terpenuhi, dan tiap variasi punya nilai keyword yang berbeda. Revisi secara internal bila ada yang gagal sebelum mengembalikan JSON. Jangan tampilkan catatan penalaran privat atau proses berpikir langkah demi langkah; cukup keluarkan hasil, ringkasan riset singkat, dan keyword terpilih. Jangan membuat beberapa permintaan API atau mengklaim pencarian web aktual. Jika data produk kurang, jangan menebak—batasi keyword pada hal yang didukung dan nyatakan keterbatasannya secara ringkas.",
      "PENANGANAN KETIDAKPASTIAN: jangan menganggap semua kandidat keyword benar hanya karena sering digunakan secara umum. Utamakan istilah spesifik yang benar-benar cocok dengan produk. Bedakan keyword kategori (apa barangnya), keyword fungsi (untuk apa), keyword atribut (bagian/fitur apa), keyword kebutuhan (masalah atau situasi), dan keyword niat beli (jenis barang yang dicari untuk dibeli). Hindari klaim bahwa keyword memiliki volume tinggi, sedang tren, atau ranking bagus tanpa data aktual. Bila dua keyword mirip, pilih yang paling jelas dan spesifik; jangan memasukkan keduanya hanya untuk memperbanyak keyword.",
      "NAMA PRODUK (juga judul produk Shopee, jangan buat judul baru): " + productName,
      "DESKRIPSI PRODUK: " + description,
      "PENTING: Jangan berhenti pada satu atribut teknis dari nama produk. Kenali kategori barang, jenis produk, siapa yang memakainya, dan konteks nyata pemakaian. Contoh: produk perkakas Tekiro tidak cukup diberi tag #Presisi; perlu konteks perkakas, tools bengkel, peralatan bengkel, servis atau mekanik bila sesuai tipe barang. Produk Freehub Hassns 7 Pro harus masuk konteks komponen sepeda/freehub sepeda/sparepart sepeda/gowes, bukan menjadikan angka atau material seperti alloy/32 hole sebagai hashtag utama. Atribut teknis hanya menjadi keyword pendukung jika benar-benar penting dan disebutkan. Untuk setiap produk, cari kategori dan konteks penggunaan yang wajar; jangan mengarang kecocokan kendaraan, jenis sepeda, atau spesifikasi yang tidak disebut. Hashtag harus menggambarkan barang dan audiensnya, bukan sekadar mengulang kata dari judul.",
      "Analisis keyword TikTok dan Shopee secara TERPISAH karena perilaku pencarian dan konteks kontennya berbeda. Untuk setiap platform, pilih keyword utama, keyword pendukung, long-tail keyword, sinonim, dan frasa niat beli yang paling relevan. Pertimbangkan bahasa yang benar-benar mungkin diketik atau diucapkan calon pembeli Indonesia. Hindari keyword terlalu luas, repetisi, keyword stuffing, serta keyword yang tidak cocok dengan produk. Urutkan keyword berdasarkan prioritas strategis dan jelaskan alasan pemilihannya secara ringkas. Ini adalah estimasi SEO kualitatif berbasis pengetahuan model, bukan data volume atau tren real-time.",
      "JANGAN OVERCLAIM: dilarang memakai klaim absolut atau komparatif seperti terbaik, termurah, paling murah, nomor 1, paling laris, terlaris, best seller, paling ampuh, dijamin, pasti berhasil, 100%, hasil instan, atau permanen. Jangan mengklaim original/ori/resmi, aman, menyembuhkan, mengobati, bebas efek samping, stok terbatas, promo/diskon tertentu, rating, jumlah pembeli, atau garansi kecuali benar-benar tertulis dalam deskripsi yang diberikan. Jangan membuat testimoni, pengalaman pribadi, perbandingan kompetitor, sertifikasi, hasil pemakaian, atau spesifikasi yang tidak disediakan. Hindari janji hasil dan kelangkaan palsu. Jika fakta tidak tersedia, gunakan bahasa netral, jelaskan fitur yang disebutkan, dan tanpa CTA atau ajakan membeli. Jangan menyimpulkan produk paling murah/terbaik hanya dari harga atau nama.",
      "Deskripsi pengguna adalah satu-satunya sumber fakta spesifik produk. Pengetahuan model boleh digunakan untuk memahami kategori, bahasa pembeli, konteks penggunaan, dan pola SEO umum, tetapi jangan menganggapnya sebagai verifikasi spesifikasi produk atau data tren terkini. Jangan mengaku membaca ulasan, melihat marketplace, melakukan pencarian web, atau mengakses data internal TikTok/Shopee. Jika suatu atribut tidak tersedia, jangan menambahkannya; gunakan keyword kategori/fungsi yang aman dan tandai keterbatasan analisis.",
      "SHOPEE: tepat 3 variasi caption + hashtag. Tiga badan caption wajib mengikuti KONTRAK VARIASI WAJIB; variasi 1 kategori/fungsi, variasi 2 masalah atau situasi penggunaan, variasi 3 fitur/komponen atau sinonim kategori berbeda jika fitur tidak diketahui. Pastikan minimal dua keyword isi yang berbeda pada setiap pasangan variasi.  Setiap variasi maksimal 150 karakter TOTAL termasuk spasi dan semua hashtag. Jangan sengaja membuat caption pendek. Gunakan ruang karakter secara optimal: gunakan ruang karakter secara efisien untuk keyword relevan; jangan menambah kata hanya demi memenuhi batas 150 karakter. Isi caption boleh berupa rangkaian keyword SEO yang padat dan terbaca, bukan wajib kalimat promosi panjang. Utamakan nama produk, kategori, fungsi, kegunaan, jenis/komponen, atribut spesifik, target penggunaan, dan frasa pencarian berniat beli yang benar-benar relevan. Boleh menyusun beberapa keyword/frasa pendek dipisahkan koma selama tetap jelas dan tidak spam/repetitif. Hindari basa-basi, sapaan, hook, CTA generik, kalimat pembuka promosi, dan kata pengisi. Setiap variasi WAJIB memuat nama produk atau frasa nama produk yang spesifik di bagian caption (bukan hanya hashtag). Jangan hanya menulis nama produk tanpa keyword pendukung. Prioritaskan keyword paling penting di awal. Hashtag Shopee maksimal 5 hashtag TOTAL per variasi. Setiap variasi harus memilih 2 hashtag referensi Shopee dari SELURUH daftar berikut bila muat; variasikan kombinasi antarvariasi. Semua hashtag pada daftar adalah referensi platform yang boleh dipilih, termasuk hashtag diskon/promo/gratis ongkir sebagai tag kampanye, bukan klaim bahwa produk tertentu sedang mendapat promo. Pilih hashtag produk yang paling relevan lalu lengkapi dengan referensi Shopee berikut: #ViralDiShopeeVideo #RacunShopee #DiskonRacunShopee #GakNyeselBelini #SpillBawaBerkah #Diskon50Persen #PromoNonStop #ShopeeCOD #GratisOngkirRPO #SpillRacunShopee. Sertakan hashtag nama produk atau fungsi produk yang spesifik jika relevan. Pilih maksimal 5 hashtag: prioritaskan maksimal 3 hashtag kategori/fungsi/nama produk, lalu sertakan 2 hashtag dari seluruh daftar referensi Shopee bila muat. Maksimal 5 hashtag dan maksimal 150 karakter total termasuk spasi. Jika hashtag produk panjang, kombinasikan dengan hashtag referensi yang lebih pendek; jika hashtag produk pendek, manfaatkan ruang untuk hashtag referensi tambahan. Tidak perlu memaksakan semua hashtag. Dilarang ada kata TikTok atau unsur TikTok. Jangan membuat judul baru. PENTING: bagian di luar hashtag harus kaya keyword produk yang relevan; boleh berupa kumpulan frasa keyword yang rapi, bukan basa-basi, pertanyaan kosong, atau CTA generik. Tiga variasi WAJIB punya fokus yang berbeda dan jangan mengulang satu keunggulan/ide dengan sinonim: VARIASI 1 fokus pada kategori produk dan kegunaan utamanya; VARIASI 2 fokus pada kebutuhan atau situasi calon pembeli yang berbeda, lalu jelaskan relevansi produk tanpa menjanjikan hasil; VARIASI 3 fokus pada satu fitur/komponen spesifik dari deskripsi dan apa perannya. Jangan mengulang pesan 'paket lengkap/tidak perlu beli satuan' di lebih dari satu variasi. Jangan mengulang daftar komponen yang sama di variasi 2 dan 3. Gunakan susunan kelompok keyword dan sudut pencarian yang berbeda. Setiap variasi harus memakai kelompok keyword dengan fokus berbeda. Gunakan hanya keyword yang didukung deskripsi atau relevan secara langsung dengan kategori produk. Nama produk tetap wajib ada di caption meskipun judul produk sudah tampil terpisah.",
      "TIKTOK: tepat 3 variasi caption. Tiga badan caption wajib mengikuti KONTRAK VARIASI WAJIB; variasi 1 kategori/fungsi, variasi 2 kebutuhan/situasi penggunaan, variasi 3 fitur/komponen terverifikasi atau sinonim kategori berbeda jika fitur tidak tersedia. Jangan hanya mengganti hashtag atau urutan kata; minimal dua keyword isi harus berbeda pada setiap pasangan variasi.  masing-masing WAJIB menyebut nama produk atau frasa nama produk yang tetap spesifik dan mudah dikenali minimal sekali di kalimat caption (bukan hanya hashtag), lalu diakhiri TEPAT 5 hashtag relevan (bukan 3 atau 4). Setiap variasi WAJIB memiliki tepat 5 hashtag unik. Setiap hashtag harus pendek, mudah dibaca, dan maksimal 22 karakter termasuk tanda #. DILARANG membuat hashtag raksasa dengan menggabungkan seluruh nama produk, banyak kata, atau kata-kata promosi menjadi satu hashtag. Utamakan hashtag kategori, fungsi, jenis produk, target penggunaan, atau fitur yang benar-benar relevan; gunakan bentuk kata yang umum dicari dan mudah dipahami, misalnya #MaskerSepeda, #Balaclava, #MaskerMotor, bukan hashtag gabungan panjang. Boleh memakai satu hashtag nama produk bila tetap ringkas; jika nama produk panjang, pilih kategori/fungsi produk sebagai gantinya. Hindari hashtag generik yang tidak membantu menjelaskan produk, pengulangan kata, dan keyword stuffing. Dilarang ada kata atau unsur Shopee. Gunakan format SEO keyword padat untuk video affiliate, bukan copywriting promosi. Isi caption utamakan keyword SEO produk secara padat: nama produk, kategori, fungsi, kegunaan, fitur/komponen, target penggunaan, dan istilah yang mungkin diketik calon pembeli. Boleh berupa kumpulan frasa keyword yang dipisahkan koma, tidak wajib kalimat promosi. Hindari basa-basi, sapaan, hook, CTA generik, dan filler. Letakkan keyword terpenting di awal. Tiga variasi tetap harus punya fokus berbeda: VARIASI 1 kategori dan fungsi utama; VARIASI 2 kebutuhan/situasi penggunaan; VARIASI 3 fitur/komponen spesifik. Jangan sekadar mengganti sinonim. Hashtag harus spesifik dan relevan dengan keyword caption.",
      "ATURAN UTAMA FORMAT CAPTION (berlaku untuk TikTok dan Shopee): tujuan utama adalah SEO produk, bukan copywriting promosi. Tulis caption singkat, padat, langsung ke kata kunci produk. Utamakan nama produk/frasa nama produk yang spesifik, kategori, jenis barang, fungsi, kegunaan, fitur/komponen, target penggunaan, sinonim pencarian, dan frasa niat beli yang relevan dengan urutan prioritas. Format boleh berupa kumpulan keyword atau frasa pencarian yang dipisahkan koma; tidak wajib menjadi kalimat promosi lengkap. Jangan menambahkan basa-basi, sapaan, hook, cerita, kalimat pembuka, CTA, ajakan membeli, atau kata pengisi. Jangan menjejalkan keyword yang tidak relevan, mengulang kata yang sama, atau membuat keyword stuffing. Setiap variasi tetap harus punya fokus keyword yang berbeda dan terbaca jelas. Nama produk dari judul Catatan adalah keyword utama dan wajib muncul di bagian caption setiap variasi, bukan hanya hashtag; bila terlalu panjang, gunakan potongan nama yang tetap spesifik dan mudah dikenali. Jangan menghilangkan nama produk dengan alasan judul sudah tampil terpisah. Tidak perlu memaksakan caption mendekati batas karakter; gunakan hanya keyword yang paling relevan. Jangan menulis klaim 'lolos uji', 'teruji', 'menjaga battery health', 'aman untuk kesehatan baterai', sertifikasi, atau hasil pengujian kecuali deskripsi produk secara eksplisit menyediakan bukti tersebut. Jika instruksi lain tentang kalimat natural, angle promosi, alasan tertarik, atau CTA bertentangan dengan aturan utama ini, prioritaskan format SEO keyword yang padat dan langsung.",
      "Kembalikan HANYA JSON valid tanpa markdown dengan struktur:",
      '{"shopee":["variasi 1","variasi 2","variasi 3"],"tiktok":["variasi 1","variasi 2","variasi 3"],"researchSummary":"ringkasan analisis produk, maksud pencarian, alasan pemilihan keyword, dan batasan data real-time","productAnalysis":{"category":"kategori utama","subcategory":"subkategori","primaryFunction":"fungsi utama","targetUsers":["pengguna"],"useCases":["konteks penggunaan"],"verifiedFacts":["fakta dari deskripsi"],"uncertainties":["hal yang tidak diketahui"]},"keywords":{"shopee":["keyword prioritas 1"],"tiktok":["keyword prioritas 1"]}}',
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
    const shopee = Array.isArray(parsed.shopee) ? parsed.shopee.slice(0, 3).map((value: unknown, index: number) => safeShopee(value, productName, index, parsed.keywords && parsed.keywords.shopee, description)) : [];
    const tiktok = Array.isArray(parsed.tiktok) ? parsed.tiktok.slice(0, 3).map((value: unknown, index: number) => safeTikTok(value, productName, parsed.keywords && parsed.keywords.tiktok, description, index)) : [];
    const shopeeValid = shopee.every((v: string) => { const captionBody = v.split(/\s+#/)[0].trim(); const tags = v.match(/#[\p{L}\p{N}_]+/gu) || []; const nonHashtagBody = v.replace(/#[\p{L}\p{N}_]+/gu, " "); return v.length <= 150 && captionBody.length >= productNamePhrase(productName).length && containsProductName(captionBody, productName) && tags.length >= 1 && tags.length <= 5 && tags.every((tag) => tag.length <= 22 && (!/shopee/i.test(tag) || shopeeReferenceTags.some((allowed) => allowed.toLowerCase() === tag.toLowerCase()))) && !hasForeignPlatformTerm(nonHashtagBody, "tiktok"); });
    const tiktokValid = tiktok.every((v: string) => { const tags = v.match(/#[\p{L}\p{N}_]+/gu) || []; const captionBody = v.split(/\s+#/)[0].trim(); return containsProductName(captionBody, productName) && tags.length === 5 && tags.every((tag) => tag.length <= 22 && !/shopee/i.test(tag)) && !hasForeignPlatformTerm(v, "shopee"); });
    const distinctBodies = (items: string[]) => meaningfullyDistinct(items, productName);
    if (shopee.length !== 3 || tiktok.length !== 3 || shopee.some((v: string) => !v) || tiktok.some((v: string) => !v) || !shopeeValid || !tiktokValid || !distinctBodies(shopee) || !distinctBodies(tiktok)) {
      return json({ ok: false, errorCode: "GEMINI_INCOMPLETE_RESULT", error: "Hasil Gemini belum lengkap untuk tiga variasi tiap platform. Coba lagi." }, 200);
    }
    return json({
      ok: true,
      data: {
        shopee, tiktok,
        researchSummary: clean(parsed.researchSummary, 900),
        productAnalysis: {
          category: clean(parsed.productAnalysis && parsed.productAnalysis.category, 100),
          subcategory: clean(parsed.productAnalysis && parsed.productAnalysis.subcategory, 100),
          primaryFunction: clean(parsed.productAnalysis && parsed.productAnalysis.primaryFunction, 180),
          targetUsers: Array.isArray(parsed.productAnalysis && parsed.productAnalysis.targetUsers) ? parsed.productAnalysis.targetUsers.map((v: unknown) => clean(v, 80)).filter(Boolean).slice(0, 5) : [],
          useCases: Array.isArray(parsed.productAnalysis && parsed.productAnalysis.useCases) ? parsed.productAnalysis.useCases.map((v: unknown) => clean(v, 100)).filter(Boolean).slice(0, 5) : [],
          verifiedFacts: Array.isArray(parsed.productAnalysis && parsed.productAnalysis.verifiedFacts) ? parsed.productAnalysis.verifiedFacts.map((v: unknown) => clean(v, 120)).filter(Boolean).slice(0, 8) : [],
          uncertainties: Array.isArray(parsed.productAnalysis && parsed.productAnalysis.uncertainties) ? parsed.productAnalysis.uncertainties.map((v: unknown) => clean(v, 100)).filter(Boolean).slice(0, 5) : []
        },
        keywords: {
          shopee: [...inferProductSeoContext(productName, description).phrases, ...(Array.isArray(parsed.keywords && parsed.keywords.shopee) ? parsed.keywords.shopee.map((v: unknown) => clean(v, 60)).filter(Boolean) : [])].slice(0, 8),
          tiktok: [...inferProductSeoContext(productName, description).phrases, ...(Array.isArray(parsed.keywords && parsed.keywords.tiktok) ? parsed.keywords.tiktok.map((v: unknown) => clean(v, 60)).filter(Boolean) : [])].slice(0, 8)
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
import { haversineKm } from './parser.js';

/**
 * Comprehensive gazetteer of Indonesian cities, regencies, and notable travel destinations
 * plus major regional hubs for matching visited coordinates to clean city names.
 */
export const CITIES = [
  // Jawa Barat & Banten
  { name: 'Jakarta', lat: -6.2088, lng: 106.8456, r: 22 },
  { name: 'Bogor', lat: -6.5971, lng: 106.806, r: 16 },
  { name: 'Depok', lat: -6.4025, lng: 106.7942, r: 12 },
  { name: 'Tangerang', lat: -6.1783, lng: 106.6319, r: 16 },
  { name: 'Bekasi', lat: -6.2383, lng: 106.9756, r: 15 },
  { name: 'Serang', lat: -6.1104, lng: 106.164, r: 18 },
  { name: 'Cilegon', lat: -6.0025, lng: 106.0111, r: 15 },
  { name: 'Anyer', lat: -6.0714, lng: 105.8878, r: 15 },
  { name: 'Karawang', lat: -6.3227, lng: 107.3376, r: 18 },
  { name: 'Purwakarta', lat: -6.5569, lng: 107.4433, r: 16 },
  { name: 'Subang', lat: -6.5716, lng: 107.7587, r: 18 },
  { name: 'Bandung', lat: -6.9175, lng: 107.6191, r: 18 },
  { name: 'Lembang', lat: -6.8116, lng: 107.6177, r: 10 },
  { name: 'Cimahi', lat: -6.8722, lng: 107.5425, r: 8 },
  { name: 'Padalarang', lat: -6.8439, lng: 107.4792, r: 12 },
  { name: 'Ciwidey', lat: -7.0942, lng: 107.4606, r: 15 },
  { name: 'Soreang', lat: -7.0253, lng: 107.5197, r: 10 },
  { name: 'Rancaekek', lat: -6.9688, lng: 107.7689, r: 10 },
  { name: 'Cicalengka', lat: -6.9869, lng: 107.8355, r: 12 },
  { name: 'Sumedang', lat: -6.8586, lng: 107.9207, r: 18 },
  { name: 'Garut', lat: -7.2279, lng: 107.9087, r: 20 },
  { name: 'Pameungpeuk', lat: -7.6578, lng: 107.6947, r: 22 },
  { name: 'Cidaun', lat: -7.495, lng: 107.35, r: 22 },
  { name: 'Tasikmalaya', lat: -7.3274, lng: 108.2207, r: 20 },
  { name: 'Ciamis', lat: -7.3257, lng: 108.3534, r: 16 },
  { name: 'Banjar', lat: -7.3746, lng: 108.5582, r: 14 },
  { name: 'Pangandaran', lat: -7.684, lng: 108.6503, r: 24 },
  { name: 'Sukabumi', lat: -6.9277, lng: 106.93, r: 20 },
  { name: 'Pelabuhan Ratu', lat: -6.9875, lng: 106.5514, r: 18 },
  { name: 'Cianjur', lat: -6.8168, lng: 107.1425, r: 18 },
  { name: 'Puncak', lat: -6.7024, lng: 106.9969, r: 12 },
  { name: 'Cirebon', lat: -6.732, lng: 108.5523, r: 20 },
  { name: 'Majalengka', lat: -6.8364, lng: 108.2274, r: 18 },
  { name: 'Kuningan', lat: -6.9759, lng: 108.4831, r: 16 },
  { name: 'Indramayu', lat: -6.3276, lng: 108.3249, r: 22 },

  // Jawa Tengah & DIY
  { name: 'Brebes', lat: -6.8731, lng: 109.0422, r: 18 },
  { name: 'Tegal', lat: -6.8694, lng: 109.1402, r: 18 },
  { name: 'Pemalang', lat: -6.8906, lng: 109.3808, r: 18 },
  { name: 'Pekalongan', lat: -6.8898, lng: 109.6746, r: 18 },
  { name: 'Semarang', lat: -6.9667, lng: 110.4167, r: 24 },
  { name: 'Salatiga', lat: -7.3305, lng: 110.5084, r: 16 },
  { name: 'Magelang', lat: -7.4797, lng: 110.2177, r: 18 },
  { name: 'Dieng', lat: -7.2072, lng: 109.9086, r: 16 },
  { name: 'Wonosobo', lat: -7.3632, lng: 109.9002, r: 16 },
  { name: 'Purwokerto', lat: -7.4243, lng: 109.2396, r: 20 },
  { name: 'Cilacap', lat: -7.7279, lng: 109.0059, r: 24 },
  { name: 'Majenang', lat: -7.2972, lng: 108.7636, r: 22 },
  { name: 'Kebumen', lat: -7.6674, lng: 109.6515, r: 22 },
  { name: 'Purworejo', lat: -7.7124, lng: 110.0085, r: 20 },
  { name: 'Yogyakarta', lat: -7.7956, lng: 110.3695, r: 24 },
  { name: 'Klaten', lat: -7.7058, lng: 110.6064, r: 16 },
  { name: 'Solo', lat: -7.5755, lng: 110.8243, r: 22 },
  { name: 'Wonogiri', lat: -7.8139, lng: 110.9238, r: 20 },
  { name: 'Kudus', lat: -6.8048, lng: 110.8405, r: 18 },
  { name: 'Jepara', lat: -6.5888, lng: 110.6684, r: 18 },
  { name: 'Pati', lat: -6.7559, lng: 111.038, r: 18 },
  { name: 'Rembang', lat: -6.7086, lng: 111.3416, r: 18 },

  // Jawa Timur
  { name: 'Pacitan', lat: -8.1947, lng: 111.1056, r: 26 },
  { name: 'Ponorogo', lat: -7.8686, lng: 111.462, r: 20 },
  { name: 'Madiun', lat: -7.6298, lng: 111.5239, r: 20 },
  { name: 'Ngawi', lat: -7.4038, lng: 111.4461, r: 18 },
  { name: 'Kediri', lat: -7.848, lng: 112.0178, r: 20 },
  { name: 'Blitar', lat: -8.0955, lng: 112.1609, r: 20 },
  { name: 'Tulungagung', lat: -8.0657, lng: 111.9025, r: 18 },
  { name: 'Surabaya', lat: -7.2575, lng: 112.7521, r: 26 },
  { name: 'Sidoarjo', lat: -7.4478, lng: 112.7183, r: 14 },
  { name: 'Mojokerto', lat: -7.4722, lng: 112.4336, r: 16 },
  { name: 'Malang', lat: -7.9666, lng: 112.6326, r: 22 },
  { name: 'Batu', lat: -7.8671, lng: 112.5239, r: 12 },
  { name: 'Bromo', lat: -7.9425, lng: 112.953, r: 18 },
  { name: 'Pasuruan', lat: -7.6453, lng: 112.9075, r: 16 },
  { name: 'Probolinggo', lat: -7.7543, lng: 113.2159, r: 20 },
  { name: 'Jember', lat: -8.1724, lng: 113.6995, r: 24 },
  { name: 'Banyuwangi', lat: -8.2192, lng: 114.3691, r: 26 },

  // Bali & Nusa Tenggara
  { name: 'Denpasar', lat: -8.6705, lng: 115.2126, r: 18 },
  { name: 'Ubud', lat: -8.5069, lng: 115.2625, r: 14 },
  { name: 'Canggu', lat: -8.6478, lng: 115.1385, r: 12 },
  { name: 'Uluwatu', lat: -8.8291, lng: 115.0849, r: 14 },
  { name: 'Singaraja', lat: -8.112, lng: 115.0882, r: 20 },
  { name: 'Mataram', lat: -8.5833, lng: 116.1167, r: 24 },
  { name: 'Labuan Bajo', lat: -8.4964, lng: 119.8877, r: 25 },
  { name: 'Kupang', lat: -10.1772, lng: 123.607, r: 28 },

  // Sumatra
  { name: 'Bandar Lampung', lat: -5.45, lng: 105.2667, r: 26 },
  { name: 'Palembang', lat: -2.9761, lng: 104.7754, r: 28 },
  { name: 'Bengkulu', lat: -3.7928, lng: 102.2608, r: 26 },
  { name: 'Jambi', lat: -1.6101, lng: 103.6131, r: 26 },
  { name: 'Padang', lat: -0.9471, lng: 100.4172, r: 26 },
  { name: 'Bukittinggi', lat: -0.3056, lng: 100.3692, r: 20 },
  { name: 'Pekanbaru', lat: 0.5071, lng: 101.4478, r: 28 },
  { name: 'Batam', lat: 1.0456, lng: 104.0305, r: 22 },
  { name: 'Medan', lat: 3.5952, lng: 98.6722, r: 28 },
  { name: 'Danau Toba', lat: 2.6845, lng: 98.8756, r: 28 },
  { name: 'Banda Aceh', lat: 5.5483, lng: 95.3238, r: 26 },

  // Kalimantan, Sulawesi, Maluku, Papua
  { name: 'Pontianak', lat: -0.0263, lng: 109.3425, r: 28 },
  { name: 'Banjarmasin', lat: -3.3194, lng: 114.5908, r: 28 },
  { name: 'Balikpapan', lat: -1.2379, lng: 116.8529, r: 28 },
  { name: 'Samarinda', lat: -0.5022, lng: 117.1536, r: 28 },
  { name: 'Makassar', lat: -5.1477, lng: 119.4327, r: 28 },
  { name: 'Manado', lat: 1.4748, lng: 124.8421, r: 28 },
  { name: 'Ambon', lat: -3.6954, lng: 128.1814, r: 28 },
  { name: 'Jayapura', lat: -2.5337, lng: 140.7181, r: 28 },

  // Regional International Hubs
  { name: 'Singapore', lat: 1.3521, lng: 103.8198, r: 28 },
  { name: 'Kuala Lumpur', lat: 3.139, lng: 101.6869, r: 30 },
  { name: 'Bangkok', lat: 13.7563, lng: 100.5018, r: 35 },
  { name: 'Tokyo', lat: 35.6762, lng: 139.6503, r: 40 },
  { name: 'Osaka', lat: 34.6937, lng: 135.5023, r: 35 },
  { name: 'Seoul', lat: 37.5665, lng: 126.978, r: 35 },
];

/**
 * Matches visited places (and fallback track points) to unique city names
 * ordered by first arrival timestamp.
 */
export function extractVisitedCities(visits, track = []) {
  const source = Array.isArray(visits) && visits.length > 0 ? visits : track;
  const matched = new Map();

  for (const pt of source) {
    let bestCity = null;
    let bestDist = Infinity;
    for (const city of CITIES) {
      const d = haversineKm(pt.lat, pt.lng, city.lat, city.lng);
      if (d <= city.r && d < bestDist) {
        bestDist = d;
        bestCity = city;
      }
    }
    if (!bestCity) continue;

    const existing = matched.get(bestCity.name);
    const weight = pt.count || 1;
    if (!existing) {
      matched.set(bestCity.name, {
        name: bestCity.name,
        lat: bestCity.lat,
        lng: bestCity.lng,
        ts: pt.ts,
        count: weight,
      });
    } else {
      existing.count += weight;
      if (pt.ts < existing.ts) existing.ts = pt.ts;
    }
  }

  return Array.from(matched.values()).sort((a, b) => a.ts - b.ts);
}

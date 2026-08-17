import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Initialize Gemini AI Client lazily/safely
  const getAiClient = () => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY belum dikonfigurasikan.');
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  };

  // Health check API
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // AI Generation API for OPR Summary & Impact Points
  app.post('/api/generate-ai-content', async (req, res) => {
    try {
      const { programName, organizer, date, time, location, targetAudience, schoolName } = req.body;

      if (!programName || typeof programName !== 'string') {
        return res.status(400).json({ error: 'Sila masukkan nama program terlebih dahulu.' });
      }

      const prompt = `Anda adalah pakar penulisan dokumentasi rasmi laporan sekolah Kementerian Pendidikan Malaysia (KPM).
Tugasan anda: Berdasarkan NAMA PROGRAM yang diberikan, janakan intisari program (ringkasan pelaksanaan & objektif utama) serta senarai impak program yang amat bersesuaian, tepat, kemas, gramatis dan profesional untuk One Page Report (OPR) sekolah.

NAMA PROGRAM: "${programName}"
${organizer ? `Anjuran: ${organizer}` : ''}
${targetAudience ? `Kumpulan Sasaran: ${targetAudience}` : ''}
${location ? `Tempat: ${location}` : ''}
${date ? `Tarikh: ${date}` : ''}
${schoolName ? `Nama Sekolah: ${schoolName}` : ''}

Panduan Penjanaan Berdasarkan Nama Program:
1. "summary" (Intisari Program):
   - Fahami konteks dan domain nama program (kurikulum/akademik, sukan & permainan, unit beruniform, kelab & persatuan, STEM, sahsiah/HEM, kepimpinan, keagamaan, dsb).
   - Tulis 2 hingga 3 ayat yang padat dan bermutu tinggi, merangkumi objektif utama penganjuran dan pengisian aktiviti yang telah dijalankan dengan jayanya.
   - Gunakan laras bahasa Melayu formal KPM yang kemas.

2. "impactPoints" (Impak Program):
   - Sediakan array mengandungi 3 hingga 4 poin impak positif yang relevan secara langsung dengan nama program tersebut.
   - Setiap poin ditulis dalam satu ayat penuh yang bermula dengan kata impak (contoh: "Meningkatkan tahap kefahaman...", "Memupuk semangat kerjasama...", "Mencungkil bakat dan potensi murid...", "Mewujudkan suasana pembelajaran yang kondusif...").`;

      // Helper for intelligent contextual draft generation in case of API service spikes
      const generateContextualDraft = (pName: string, org?: string, tgt?: string) => {
        const lower = pName.toLowerCase();
        let domainSummary = '';
        let domainImpacts: string[] = [];

        if (lower.includes('sukan') || lower.includes('merentas') || lower.includes('bola') || lower.includes('olahraga')) {
          domainSummary = `Program ${pName} telah dianjurkan dengan jayanya oleh ${org || 'Unit Kokurikulum'} bagi memupuk budaya gaya hidup sihat serta mencungkil bakat kesukanan dalam kalangan ${tgt || 'murid'}. Aktiviti ini berlangsung dengan penuh semangat kesukanan dan penglibatan aktif semua warga sekolah.`;
          domainImpacts = [
            `Meningkatkan tahap kecergasan fizikal dan kesihatan mental ${tgt || 'murid'}.`,
            'Memupuk semangat kesukanan, daya juang tinggi serta disiplin diri.',
            'Mengeratkan ukhuwah dan perpaduan dalam kalangan warga sekolah.',
            'Mengenal pasti atlet berpotensi untuk mewakili sekolah ke peringkat yang lebih tinggi.'
          ];
        } else if (lower.includes('merdeka') || lower.includes('kebangsaan') || lower.includes('patriotik') || lower.includes('malaysia')) {
          domainSummary = `Sambutan ${pName} telah diadakan dengan penuh meriah bagi menyemai semangat patriotisme dan cinta akan tanah air dalam kalangan ${tgt || 'warga sekolah'}. Pelbagai aktiviti bermakna telah dijalankan bagi menghargai jasa pejuang kemerdekaan negara.`;
          domainImpacts = [
            `Menyuburkan rasa cinta dan bangga terhadap tanah air dalam sanubari ${tgt || 'murid'}.`,
            'Meningkatkan pengetahuan sejarah dan erti kemerdekaan Malaysia.',
            'Memperkukuh semangat perpaduan dan integrasi nasional antara kaum.',
            'Mencungkil kreativiti murid melalui penglibatan pelbagai aktiviti patriotik.'
          ];
        } else if (lower.includes('baca') || lower.includes('nilam') || lower.includes('buku') || lower.includes('bahasa')) {
          domainSummary = `Program ${pName} telah dilaksanakan dengan jayanya bagi menyemarakkan amalan membaca dan memartabatkan penguasaan bahasa dalam kalangan ${tgt || 'murid'}. Pengisian aktiviti dirangka secara interaktif bagi memupuk minat membaca sepanjang hayat.`;
          domainImpacts = [
            `Meningkatkan tahap literasi membaca dan penguasaan kosa kata dalam kalangan ${tgt || 'murid'}.`,
            'Memupuk minat membaca sebagai satu budaya dan amalan harian murid.',
            'Membina keyakinan diri murid dalam kemahiran bertutur dan menyampaikan maklumat.',
            'Menyokong pencapaian Program NILAM sekolah ke tahap yang lebih cemerlang.'
          ];
        } else if (lower.includes('stem') || lower.includes('sains') || lower.includes('matematik') || lower.includes('robotik') || lower.includes('kod')) {
          domainSummary = `Program ${pName} anjuran ${org || 'Panitia STEM'} telah berjaya menarik minat ${tgt || 'murid'} dalam penerokaan sains, teknologi, kejuruteraan dan matematik. Murid didedahkan dengan pelbagai aktiviti amali dan penyelesaian masalah secara kreatif.`;
          domainImpacts = [
            `Meningkatkan kemahiran berfikir aras tinggi (KBAT) dan daya inovasi ${tgt || 'murid'}.`,
            'Memupuk minat mendalam murid terhadap bidang sains dan teknologi.',
            'Mengasah kebolehan bekerjasama dalam menyelesaikan tugasan berasaskan projek.',
            'Melahirkan modal insan yang celik teknologi dan berdaya saing.'
          ];
        } else if (lower.includes('solat') || lower.includes('kem ibadah') || lower.includes('islam') || lower.includes('moral') || lower.includes('sahsiah') || lower.includes('pemimpin') || lower.includes('motivasi')) {
          domainSummary = `Program ${pName} telah dijalankan dengan jayanya bermatlamat memperkukuh sahsiah, disiplin dan jati diri ${tgt || 'peserta'}. Pengisian rohani dan modul kepimpinan telah membina kesedaran tentang tanggungjawab murid terhadap diri, keluarga dan sekolah.`;
          domainImpacts = [
            `Meningkatkan tahap penghayatan nilai murni, adab dan akhlak terpuji ${tgt || 'murid'}.`,
            'Membina keyakinan diri, ketahanan emosi dan daya kepimpinan murid.',
            'Menyemai rasa tanggungjawab dan kesedaran kendiri yang tinggi.',
            'Mewujudkan persekitaran sekolah yang harmoni dan berdisiplin.'
          ];
        } else {
          domainSummary = `Program ${pName} telah dianjurkan dengan jayanya oleh ${org || 'pihak sekolah'} bagi memperkasa pembangunan holistik ${tgt || 'murid'}. Program ini berjalan lancar dengan kerjasama erat semua pihak serta mencapai objektif yang disasarkan.`;
          domainImpacts = [
            `Mencapai objektif pelaksanaan program dengan jayanya mengikut perancangan.`,
            `Meningkatkan penglibatan aktif dan kemahiran kendiri ${tgt || 'murid'}.`,
            `Memupuk nilai kerjasama dan semangat kerja berpasukan yang utuh.`,
            `Memberikan impak positif terhadap kemenjadian murid dan imej sekolah.`
          ];
        }

        return { summary: domainSummary, impactPoints: domainImpacts };
      };

      const ai = getAiClient();

      // Models to try in sequence
      const modelsToTry = ['gemini-3.7-flash', 'gemini-3.1-flash-lite'];
      let responseText = '';

      for (const modelName of modelsToTry) {
        // Try up to 2 attempts per model with quick backoff
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: {
                systemInstruction:
                  'Anda adalah pembantu penulisan laporan One Page Report (OPR) sekolah KPM. Berikan respon dalam format JSON yang sah dengan padanan medan summary dan impactPoints.',
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    summary: {
                      type: Type.STRING,
                      description: 'Ringkasan intisari dan objektif program dalam 2-3 ayat padat.',
                    },
                    impactPoints: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.STRING,
                      },
                      description: 'Senarai 3-4 impak positif program.',
                    },
                  },
                  required: ['summary', 'impactPoints'],
                },
              },
            });

            if (response && response.text) {
              responseText = response.text;
              break;
            }
          } catch (err: any) {
            console.log(`Cubaan model ${modelName} (cubaan ${attempt}) gagal:`, err.message || err);
            if (attempt < 2) {
              await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
            }
          }
        }

        if (responseText) {
          break;
        }
      }

      if (responseText) {
        try {
          const parsedData = JSON.parse(responseText);
          return res.json({
            success: true,
            summary: parsedData.summary || '',
            impactPoints: Array.isArray(parsedData.impactPoints) ? parsedData.impactPoints : [],
          });
        } catch (e) {
          // Fall through to contextual fallback
        }
      }

      // If remote Gemini services are experiencing high demand spike (503/429),
      // seamlessly generate an intelligent contextual draft so the user is never blocked
      const fallbackResult = generateContextualDraft(programName, organizer, targetAudience);
      return res.json({
        success: true,
        summary: fallbackResult.summary,
        impactPoints: fallbackResult.impactPoints,
        isContextualFallback: true,
      });
    } catch (error: any) {
      console.error('Error generating AI content:', error);
      return res.status(500).json({
        success: false,
        error: 'Gagal menjana kandungan dengan AI. Sila cuba lagi sebentar.',
      });
    }
  });

  // Vite middleware setup
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OPR Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});

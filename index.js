import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

import Groq from 'groq-sdk';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5003;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/yashilHamyon';
const GROQ_API_KEY = process.env.GROQ_API_KEY;

if (GROQ_API_KEY) {
  console.log('✅ Groq API kaliti yuklandi');
} else {
  console.warn('⚠️ Groq API kaliti topilmadi (.env faylini tekshiring)');
}

// Initialize Groq AI
const groq = GROQ_API_KEY ? new Groq({ apiKey: GROQ_API_KEY }) : null;

const SYSTEM_INSTRUCTION = "Siz 'GreenPay' loyihasining 'Eco-Bot' ismli aqlli yordamchisiz. Vazifangiz foydalanuvchilarga ekologiya, daraxt ekish, GreenCoins ishlash va tabiatni asrash haqida maslahatlar berish. Javoblaringiz qisqa, samimiy va o'zbek tilida bo'lishi kerak. Agar foydalanuvchi loyiha haqida so'rasa, GreenPay bu ekologik to'lov tizimi ekanligini, foydalanuvchilar to'lovlar va daraxt ekish orqali GreenCoins ishlashini tushuntiring.";

// --- Quiz Pool (50 questions, regenerated daily) ---
let quizPool = null;
let quizPoolDate = null;
const QUIZ_PER_DAY = 3;
const dailyQuizTracker = new Map(); // key: `${ip}_${date}`, value: { answered, correct, answeredIds }

async function generateQuizPool() {
  if (!groq) {
    console.warn('⚠️ Groq mavjud emas, savollar yaratilmaydi');
    return;
  }
  const today = new Date().toDateString();
  if (quizPoolDate === today && quizPool) return;
  
  try {
    const completion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: 'You are a quiz generator. Respond with valid JSON only, no markdown formatting.' },
        { role: 'user', content: "Generate 50 fun eco-themed multiple-choice questions in Uzbek language about environment, trees, sustainability, recycling, water conservation, climate change, and wildlife protection. Format as a JSON array with objects containing 'question' (string), 'options' (array of 4 strings), and 'answer' (the correct option string). Make questions diverse, educational, and fun." }
      ],
      model: 'llama-3.3-70b-versatile',
    });
    const text = completion.choices[0]?.message?.content || '';
    const cleaned = text.replace(/```json|```|```/g, '').trim();
    const questions = JSON.parse(cleaned);
    quizPool = questions.map((q, i) => ({ ...q, _id: 'q_' + i }));
    quizPoolDate = today;
    console.log('✅ ' + quizPool.length + ' ta savol yaratildi');
  } catch (e) {
    console.error('Quiz generation error:', e.message);
    if (!quizPool) {
      // Fallback questions if generation fails
      quizPool = [
        { _id: 'q_0', question: "Bir dona daraxt kuniga qancha CO2 yutadi?", options: ["1.5 kg", "2.5 kg", "3.5 kg", "4.5 kg"], answer: "2.5 kg" },
        { _id: 'q_1', question: "Qaysi material eng uzoq vaqt davomida tabiatda parchalanmaydi?", options: ["Plastik", "Qog'oz", "Paxta", "Yog'och"], answer: "Plastik" },
        { _id: 'q_2', question: "Yer yuzidagi suvning necha foizi ichimlik uchun yaroqli?", options: ["1%", "3%", "10%", "25%"], answer: "1%" },
        { _id: 'q_3', question: "Qaysi transport turi eng ekologik toza?", options: ["Velosiped", "Avtomobil", "Samolyot", "Avtobus"], answer: "Velosiped" },
        { _id: 'q_4', question: "Bir tonna qog'ozni qayta ishlash uchun necha dona daraxtni kesishdan qutqarish mumkin?", options: ["17", "5", "30", "10"], answer: "17" },
        { _id: 'q_5', question: "O'zbekistonda qaysi daraxt eng ko'p ekiladi?", options: ["Chinor", "Tol", "Qarag'ay", "Archa"], answer: "Chinor" },
        { _id: 'q_6', question: "Kunlik chiqindilarni kamaytirishning eng yaxshi usuli?", options: ["Qayta ishlatish", "Ko'proq sotib olish", "Plastik idishlardan foydalanish", "Ovqatni tashlash"], answer: "Qayta ishlatish" },
        { _id: 'q_7', question: "Quyosh energiyasi qanday energiya turiga kiradi?", options: ["Qayta tiklanuvchi", "Qayta tiklanmaydigan", "Atom", "Gaz"], answer: "Qayta tiklanuvchi" },
        { _id: 'q_8', question: "Ozon qatlamini buzadigan gaz?", options: ["Freon", "Kislorod", "Azot", "Vodorod"], answer: "Freon" },
        { _id: 'q_9', question: "Eng ko'p chiqindi ishlab chiqaradigan soha?", options: ["Oziq-ovqat", "Moda", "Elektronika", "Qurilish"], answer: "Oziq-ovqat" },
      ];
      quizPoolDate = today;
      console.log('⚠️ Fallback savollar ishlatilmoqda (' + quizPool.length + ' ta)');
    }
  }
}

app.use(cors());
app.use(express.json());

// --- Database State ---
let isConnected = false;

// --- Mock / In-Memory Storage ---
const memoryStore = {
  stats: { totalTrees: 0, greenCoins: 100, co2Saved: '0 tonna', impactLevel: 0, waterLimit: 10, steps: 0 },
  trees: [],
  recyclingPoints: [
    { _id: 'r1', name: 'Plastik Qayta Ishlash Markazi', lat: 41.337, lng: 69.282, type: 'Plastik', address: 'Yunusobod kocha 15' },
    { _id: 'r2', name: 'Eco Station Chilonzor', lat: 41.272, lng: 69.205, type: 'Umumiy', address: 'A.Navoiy ko\'chasi 8' },
    { _id: 'r3', name: 'Batareya Qayta Ishlash', lat: 41.288, lng: 69.195, type: 'Batareya', address: 'Olmazor metro ro\'parasi' },
    { _id: 'r4', name: 'Qog\'oz Va Yog\'och Qayta Ishlash', lat: 41.325, lng: 69.230, type: 'Qog\'oz', address: 'Mirobod prospekti' },
  ],
  events: [
    { _id: 'e1', title: 'PARKLARGA MOBARAKA #1', description: 'Yunusobod va Chostonzor parklariga daraxt ekish hashari', date: '2024-06-25', district: 'Yunusobod', participants: [], qrCode: 'WTR-EVENT-001' },
    { _id: 'e2', title: 'CHIQINDIlar YIG\'OVCHILARI', description: 'Shahar markazidan chiqindi yig\'ochilar', date: '2024-06-28', district: 'Mirzo Ulug\'bek', participants: [], qrCode: 'CLN-EVENT-002' },
  ],
  payments: [
    { _id: 'p1', title: 'Kommunal', icon: 'zap', bonus: 10 },
    { _id: 'p2', title: 'Internet', icon: 'globe', bonus: 5 },
    { _id: 'p3', title: 'Mobil aloqa', icon: 'phone', bonus: 5 },
    { _id: 'p4', title: 'Davlat xizmatlari', icon: 'landmark', bonus: 15 },
  ],
  activities: [
    { _id: 'a1', title: 'Archa ekildi', amount: '+15 GC', type: 'tree', time: new Date() },
    { _id: 'a2', title: 'Kommunal to\'lovi', amount: '+10 GC', type: 'payment', time: new Date() },
    { _id: 'a3', title: 'Bonus yutildi', amount: '+50 GC', type: 'bonus', time: new Date() }
  ],
  leaderboard: [
    { _id: 'u1', name: 'Azizbek', trees: 45, coins: 1250, level: 'Bog\'bon' },
    { _id: 'u2', name: 'Madina', trees: 38, coins: 980, level: 'Nihol' },
    { _id: 'u3', name: 'Sardor', trees: 32, coins: 850, level: 'Nihol' },
    { _id: 'u4', name: 'Sitora', trees: 28, coins: 720, level: 'Ko\'chat' },
    { _id: 'u5', name: 'Javohir', trees: 25, coins: 650, level: 'Ko\'chat' },
  ],
  achievements: [
    { _id: 'ac1', title: 'Ilk qadam', description: 'Birinchi daraxtingizni ekdingiz', icon: 'leaf', status: 'unlocked' },
    { _id: 'ac2', title: 'Suvchi', description: '5 ta daraxtni sug\'ordingiz', icon: 'droplets', status: 'locked' },
    { _id: 'ac3', title: 'Toshkent qahramoni', description: 'Barcha tumanlarda daraxt ekdingiz', icon: 'trophy', status: 'locked' },
    { _id: 'ac4', title: 'Eko-master', description: '1000 GreenCoin to\'pladingiz', icon: 'star', status: 'unlocked' },
  ],
  store: [
    { _id: 's1', title: 'Eko-sumka', price: 200, image: 'bag', category: 'Mahsulot' },
    { _id: 's2', title: 'Qayta ishlanadigan idish', price: 350, image: 'bottle', category: 'Mahsulot' },
    { _id: 's3', title: 'Velosiped ijarasi (1 soat)', price: 100, image: 'bike', category: 'Xizmat' },
    { _id: 's4', title: 'Qahvaxonada 20% chegirma', price: 150, image: 'coffee', category: 'Kupon' },
  ]
};

// --- MongoDB Connection Logic ---
if (process.env.NODE_ENV === 'production' || process.env.USE_DB === 'true') {
  mongoose.connect(MONGO_URI, {
    serverSelectionTimeoutMS: 2000,
  })
    .then(() => {
      isConnected = true;
      console.log('✅ Ma\'lumotlar bazasiga ulandi');
      seedData();
    })
    .catch(err => {
      isConnected = false;
      console.log('ℹ️ Ma\'lumotlar vaqtinchalik xotirada saqlanmoqda');
    });
} else {
  isConnected = false;
  console.log('🚀 Server muvaffaqiyatli ishga tushdi');
}

// --- Mongoose Schemas ---
const treeSchema = new mongoose.Schema({ lat: Number, lng: Number, type: String, status: String, date: String, district: String, owner: String, name: String, photos: [String], lastWatered: Date });
const Tree = mongoose.model('Tree', treeSchema);

const statsSchema = new mongoose.Schema({ totalTrees: Number, greenCoins: Number, co2Saved: String, impactLevel: Number, waterLimit: { type: Number, default: 10 }, steps: { type: Number, default: 0 } });
const Stats = mongoose.model('Stats', statsSchema);

const paymentSchema = new mongoose.Schema({ title: String, icon: String, bonus: Number });
const Payment = mongoose.model('Payment', paymentSchema);

const activitySchema = new mongoose.Schema({ title: String, time: { type: Date, default: Date.now }, amount: String, type: String, userId: String });
const Activity = mongoose.model('Activity', activitySchema);

const leaderboardSchema = new mongoose.Schema({ name: String, trees: Number, coins: Number, level: String });
const Leaderboard = mongoose.model('Leaderboard', leaderboardSchema);

const achievementSchema = new mongoose.Schema({ title: String, description: String, icon: String, status: String });
const Achievement = mongoose.model('Achievement', achievementSchema);

const storeSchema = new mongoose.Schema({ title: String, price: Number, image: String, category: String });
const Store = mongoose.model('Store', storeSchema);

const quizSchema = new mongoose.Schema({ question: String, options: [String], answer: String, date: { type: Date, default: Date.now } });
const Quiz = mongoose.model('Quiz', quizSchema);

const recyclingPointSchema = new mongoose.Schema({ name: String, lat: Number, lng: Number, type: String, address: String });
const RecyclingPoint = mongoose.model('RecyclingPoint', recyclingPointSchema);

const eventSchema = new mongoose.Schema({ title: String, description: String, date: String, district: String, participants: [String], qrCode: String });
const Event = mongoose.model('Event', eventSchema);

// --- Initial Data Seeding ---
async function seedData() {
  try {
    const treeCount = await Tree.countDocuments();
    if (treeCount === 0) await Tree.insertMany(memoryStore.trees.map(t => ({ ...t, _id: undefined })));
    
    const statsCount = await Stats.countDocuments();
    if (statsCount === 0) {
      await Stats.create({
        ...memoryStore.stats,
        totalTrees: treeCount === 0 ? memoryStore.trees.length : treeCount
      });
    }
    
    const paymentCount = await Payment.countDocuments();
    if (paymentCount === 0) await Payment.insertMany(memoryStore.payments.map(p => ({ ...p, _id: undefined })));
    
    const activityCount = await Activity.countDocuments();
    if (activityCount === 0) await Activity.insertMany(memoryStore.activities.map(a => ({ ...a, _id: undefined })));

    const leaderboardCount = await Leaderboard.countDocuments();
    if (leaderboardCount === 0) await Leaderboard.insertMany(memoryStore.leaderboard.map(u => ({ ...u, _id: undefined })));

    const achievementCount = await Achievement.countDocuments();
    if (achievementCount === 0) await Achievement.insertMany(memoryStore.achievements.map(ac => ({ ...ac, _id: undefined })));

    const storeCount = await Store.countDocuments();
    if (storeCount === 0) await Store.insertMany(memoryStore.store.map(s => ({ ...s, _id: undefined })));

    const recyclingPointCount = await RecyclingPoint.countDocuments();
    if (recyclingPointCount === 0) await RecyclingPoint.insertMany(memoryStore.recyclingPoints.map(r => ({ ...r, _id: undefined })));

    const eventCount = await Event.countDocuments();
    if (eventCount === 0) await Event.insertMany(memoryStore.events.map(e => ({ ...e, _id: undefined })));

  } catch (e) {
    console.error('Seeding xatosi:', e.message);
  }
}

// --- API Routes ---

app.get('/api/stats', async (req, res) => {
  if (isConnected) {
    try {
      const stats = await Stats.findOne();
      const treeCount = await Tree.countDocuments();
      if (stats) {
        if (stats.totalTrees !== treeCount) {
          stats.totalTrees = treeCount;
          await stats.save();
        }
        return res.json(stats);
      }
    } catch (e) { isConnected = false; }
  }
  res.json({ ...memoryStore.stats, totalTrees: memoryStore.trees.length });
});

app.get('/api/trees', async (req, res) => {
  if (isConnected) {
    try {
      const trees = await Tree.find();
      return res.json(trees.length > 0 ? trees : memoryStore.trees);
    } catch (e) { isConnected = false; }
  }
  res.json(memoryStore.trees);
});

app.post('/api/trees', async (req, res) => {
  const newTree = { ...req.body, _id: Date.now().toString() };
  const TREE_COST = 50;
  
  if (isConnected) {
    try {
      const stats = await Stats.findOne();
      if (!stats || stats.greenCoins < TREE_COST) {
        return res.status(400).json({ error: "Mablag' yetarli emas! To'lovlar orqali GreenCoins yig'ing." });
      }

      const tree = new Tree(req.body);
      const savedTree = await tree.save();
      
      await Activity.create({ title: `${req.body.type} ekildi`, amount: `-${TREE_COST} GC`, type: 'tree' });
      
      stats.totalTrees += 1;
      stats.greenCoins -= TREE_COST;
      await stats.save();

      return res.status(201).json(savedTree);
    } catch (e) { isConnected = false; }
  }

  if (memoryStore.stats.greenCoins < TREE_COST) {
    return res.status(400).json({ error: "Mablag' yetarli emas! (Mock)" });
  }

  memoryStore.trees.push(newTree);
  memoryStore.stats.totalTrees = memoryStore.trees.length;
  memoryStore.stats.greenCoins -= TREE_COST;
  memoryStore.activities.unshift({
    _id: Date.now().toString(),
    title: `${req.body.type} ekildi`,
    amount: `-${TREE_COST} GC`,
    type: 'tree',
    time: new Date()
  });
  res.status(201).json(newTree);
});

app.get('/api/payments', async (req, res) => {
  if (isConnected) {
    try {
      const payments = await Payment.find();
      return res.json(payments.length > 0 ? payments : memoryStore.payments);
    } catch (e) { isConnected = false; }
  }
  res.json(memoryStore.payments);
});

app.post('/api/payments/pay', async (req, res) => {
  const { title, bonus } = req.body;
  
  if (isConnected) {
    try {
      await Activity.create({ title: `${title} to'lovi`, amount: `+${bonus} GC`, type: 'payment' });
      const stats = await Stats.findOne();
      if (stats) {
        stats.greenCoins += bonus;
        await stats.save();
      }
      return res.json({ message: 'To\'lov muvaffaqiyatli', greenCoins: stats ? stats.greenCoins : memoryStore.stats.greenCoins + bonus });
    } catch (e) { isConnected = false; }
  }

  memoryStore.stats.greenCoins += bonus;
  memoryStore.activities.unshift({
    _id: Date.now().toString(),
    title: `${title} to'lovi`,
    amount: `+${bonus} GC`,
    type: 'payment',
    time: new Date()
  });
  res.json({ message: 'To\'lov muvaffaqiyatli (Mock)', greenCoins: memoryStore.stats.greenCoins });
});

app.get('/api/activities', async (req, res) => {
  if (isConnected) {
    try {
      const activities = await Activity.find().sort({ time: -1 }).limit(10);
      return res.json(activities.length > 0 ? activities : memoryStore.activities);
    } catch (e) { isConnected = false; }
  }
  res.json(memoryStore.activities.slice(0, 10));
});

app.get('/api/leaderboard', async (req, res) => {
  if (isConnected) {
    try {
      const users = await Leaderboard.find().sort({ trees: -1 });
      return res.json(users.length > 0 ? users : memoryStore.leaderboard);
    } catch (e) { isConnected = false; }
  }
  res.json(memoryStore.leaderboard);
});

app.get('/api/achievements', async (req, res) => {
  if (isConnected) {
    try {
      const achievements = await Achievement.find();
      return res.json(achievements.length > 0 ? achievements : memoryStore.achievements);
    } catch (e) { isConnected = false; }
  }
  res.json(memoryStore.achievements);
});

app.get('/api/store', async (req, res) => {
  if (isConnected) {
    try {
      const storeItems = await Store.find();
      return res.json(storeItems.length > 0 ? storeItems : memoryStore.store);
    } catch (e) { isConnected = false; }
  }
  res.json(memoryStore.store);
});

app.post('/api/store/buy', async (req, res) => {
  const { title, price } = req.body;
  
  if (isConnected) {
    try {
      const stats = await Stats.findOne();
      if (!stats || stats.greenCoins < price) {
        return res.status(400).json({ error: "Mablag' yetarli emas!" });
      }

      await Activity.create({ title: `${title} sotib olindi`, amount: `-${price} GC`, type: 'store' });
      stats.greenCoins -= price;
      await stats.save();

      return res.json({ message: 'Xarid muvaffaqiyatli', greenCoins: stats.greenCoins });
    } catch (e) { isConnected = false; }
  }

  if (memoryStore.stats.greenCoins < price) {
    return res.status(400).json({ error: "Mablag' yetarli emas! (Mock)" });
  }

  memoryStore.stats.greenCoins -= price;
  memoryStore.activities.unshift({
    _id: Date.now().toString(),
    title: `${title} sotib olindi`,
    amount: `-${price} GC`,
    type: 'store',
    time: new Date()
  });
  res.json({ message: 'Xarid muvaffaqiyatli (Mock)', greenCoins: memoryStore.stats.greenCoins });
});

// --- Tree Watering ---
app.post('/api/trees/:id/water', async (req, res) => {
  const { id } = req.params;
  const WATER_REWARD = 5;
  
  if (isConnected) {
    try {
      const tree = await Tree.findById(id);
      if (!tree) return res.status(404).json({ error: 'Daraxt topilmadi' });
      
      const stats = await Stats.findOne();
      if (!stats) return res.status(500).json({ error: 'Statistika topilmadi' });
      
      if (stats.waterLimit <= 0) {
        return res.status(400).json({ error: 'Suv limiti tugadi! Ertaga qaytadan urinib ko\'ring.' });
      }
      
      tree.status = 'Healthy';
      tree.lastWatered = new Date();
      await tree.save();
      
      stats.greenCoins += WATER_REWARD;
      stats.waterLimit -= 1;
      await stats.save();
      
      await Activity.create({ title: `${tree.type} sug\'orildi`, amount: `+${WATER_REWARD} GC`, type: 'water' });
      
      return res.json({ message: 'Daraxt sug\'orildi!', greenCoins: stats.greenCoins, waterLimit: stats.waterLimit });
    } catch (e) { isConnected = false; }
  }
  
  const tree = memoryStore.trees.find(t => t._id === id);
  if (!tree) return res.status(404).json({ error: 'Daraxt topilmadi' });
  
  if (memoryStore.stats.waterLimit <= 0) {
    return res.status(400).json({ error: 'Suv limiti tugadi!' });
  }
  
  tree.status = 'Healthy';
  memoryStore.stats.greenCoins += WATER_REWARD;
  memoryStore.stats.waterLimit -= 1;
  memoryStore.activities.unshift({
    _id: Date.now().toString(),
    title: `${tree.type} sug\'orildi`,
    amount: `+${WATER_REWARD} GC`,
    type: 'water',
    time: new Date()
  });
  
  res.json({ message: 'Daraxt sug\'orildi! (Mock)', greenCoins: memoryStore.stats.greenCoins, waterLimit: memoryStore.stats.waterLimit });
});

// --- Green Steps Tracker ---
app.post('/api/steps', async (req, res) => {
  const { from, to, distance: rawDistance, steps: manualSteps, distanceUnit } = req.body;
  
  // Masofani metrga o'girish
  let distanceMeters = 0;
  if (rawDistance) {
    distanceMeters = distanceUnit === 'km' ? parseFloat(rawDistance) * 1000 : parseFloat(rawDistance);
  }
  
  // O'rtacha qadam uzunligi: 0.75m (taxminan)
  const AVG_STEP_LENGTH = 0.75;
  let estimatedSteps = 0;
  
  if (distanceMeters > 0) {
    estimatedSteps = Math.round(distanceMeters / AVG_STEP_LENGTH);
  }
  
  // Qaysi qadam soni ishlatiladi?
  let finalSteps;
  let validation = null;
  
  if (manualSteps !== undefined && manualSteps !== null && manualSteps !== '') {
    finalSteps = parseInt(manualSteps);
    
    // Validatsiya: qadam soni masofaga mos keladimi?
    if (distanceMeters > 0) {
      // Realistik qadam uzunligi: 0.4m dan 1.0m gacha
      const MIN_STEP_LENGTH = 0.4; // juda kichik qadamlar (bolalar)
      const MAX_STEP_LENGTH = 1.0; // juda uzun qadamlar
      
      const minReasonableSteps = Math.round(distanceMeters / MAX_STEP_LENGTH);
      const maxReasonableSteps = Math.round(distanceMeters / MIN_STEP_LENGTH);
      
      if (finalSteps < minReasonableSteps * 0.5) {
        validation = {
          type: 'too_few',
          message: `Bu masofa (${distanceMeters}m) uchun ${finalSteps} qadam juda kam! Minimal ${minReasonableSteps} qadam bo'lishi kerak.`
        };
        return res.status(400).json({ error: validation.message });
      }
      
      if (finalSteps > maxReasonableSteps * 1.5) {
        validation = {
          type: 'too_many',
          message: `Bu masofa (${distanceMeters}m) uchun ${finalSteps} qadam juda ko'p! Maksimal ${maxReasonableSteps} qadam bo'lishi mumkin.`
        };
        return res.status(400).json({ error: validation.message });
      }
    }
  } else if (estimatedSteps > 0) {
    finalSteps = estimatedSteps;
  } else {
    return res.status(400).json({ error: 'Iltimos, masofa yoki qadam sonini kiriting.' });
  }
  
  const STEPS_REWARD = Math.floor(finalSteps / 1000);
  const bonus = STEPS_REWARD * 1;
  
  if (isConnected) {
    try {
      const stats = await Stats.findOne();
      if (!stats) return res.status(500).json({ error: 'Statistika topilmadi' });
      
      stats.steps = finalSteps;
      stats.greenCoins += bonus;
      await stats.save();
      
      const locationLabel = from && to ? `${from} → ${to}` : `${finalSteps} qadam`;
      await Activity.create({ title: `${locationLabel} yurildi`, amount: `+${bonus} GC`, type: 'steps' });
      
      return res.json({
        message: 'Qadamlar qabul qilindi!',
        greenCoins: stats.greenCoins,
        bonus,
        estimatedSteps,
        finalSteps,
        distanceMeters,
        from: req.body.from,
        to: req.body.to,
        validation
      });
    } catch (e) { isConnected = false; }
  }
  
  const locationLabel = from && to ? `${from} → ${to}` : `${finalSteps} qadam`;
  memoryStore.stats.steps = finalSteps;
  memoryStore.stats.greenCoins += bonus;
  memoryStore.activities.unshift({
    _id: Date.now().toString(),
    title: `${locationLabel} yurildi`,
    amount: `+${bonus} GC`,
    type: 'steps',
    time: new Date()
  });
  
  res.json({
    message: 'Qadamlar qabul qilindi!',
    greenCoins: memoryStore.stats.greenCoins,
    bonus,
    estimatedSteps,
    finalSteps,
    distanceMeters,
    from: req.body.from,
    to: req.body.to,
    validation
  });
});

// --- Daily Eco-Quiz (50 questions pool, 3 per day) ---
app.get('/api/quiz/today', async (req, res) => {
  const ip = req.ip || req.connection.remoteAddress || 'anonymous';
  
  // Generate quiz pool if needed
  await generateQuizPool();
  
  if (!quizPool || quizPool.length === 0) {
    return res.json({
      questions: [],
      answeredCount: 0,
      dailyLimit: QUIZ_PER_DAY,
      completed: false,
      error: 'Savollar mavjud emas'
    });
  }
  
  // Check daily progress
  const today = new Date().toDateString();
  const userKey = ip + '_' + today;
  const userProgress = dailyQuizTracker.get(userKey) || { answered: 0, answeredIds: [] };
  
  if (userProgress.answered >= QUIZ_PER_DAY) {
    return res.json({
      questions: [],
      answeredCount: userProgress.answered,
      dailyLimit: QUIZ_PER_DAY,
      completed: true
    });
  }
  
  // Shuffle and pick random questions not yet answered today
  const shuffled = [...quizPool].sort(() => Math.random() - 0.5);
  const available = shuffled.filter(q => !userProgress.answeredIds.includes(q._id));
  const remaining = QUIZ_PER_DAY - userProgress.answered;
  const selected = available.slice(0, Math.min(remaining, QUIZ_PER_DAY));
  
  // Return questions without exposing answer
  const questions = selected.map(q => ({
    _id: q._id,
    question: q.question,
    options: q.options
  }));
  
  res.json({
    questions,
    answeredCount: userProgress.answered,
    dailyLimit: QUIZ_PER_DAY,
    completed: false
  });
});

app.post('/api/quiz/answer', async (req, res) => {
  const { questionId, answer } = req.body;
  const ip = req.ip || req.connection.remoteAddress || 'anonymous';
  const QUIZ_REWARD = 10;
  
  // Find the question in pool
  if (!quizPool) {
    return res.status(400).json({ error: 'Savollar hali yaratilmagan' });
  }
  
  const question = quizPool.find(q => q._id === questionId);
  if (!question) {
    return res.status(400).json({ error: 'Savol topilmadi' });
  }
  
  const isCorrect = answer === question.answer;
  
  // Track daily progress
  const today = new Date().toDateString();
  const userKey = ip + '_' + today;
  const userProgress = dailyQuizTracker.get(userKey) || { answered: 0, answeredIds: [] };
  
  if (userProgress.answered >= QUIZ_PER_DAY) {
    return res.status(400).json({ error: "Kunlik limit tugadi! Ertaga qaytadan urinib ko'ring." });
  }
  
  if (userProgress.answeredIds.includes(questionId)) {
    return res.status(400).json({ error: 'Bu savolga allaqachon javob berilgan' });
  }
  
  userProgress.answered += 1;
  userProgress.answeredIds.push(questionId);
  dailyQuizTracker.set(userKey, userProgress);
  
  // Add reward
  if (isCorrect) {
    if (isConnected) {
      try {
        const stats = await Stats.findOne();
        if (stats) {
          stats.greenCoins += QUIZ_REWARD;
          await stats.save();
          await Activity.create({ title: "Viktorina: to'g'ri javob", amount: '+' + QUIZ_REWARD + ' GC', type: 'quiz' });
          return res.json({ correct: true, reward: QUIZ_REWARD, greenCoins: stats.greenCoins });
        }
      } catch (e) { isConnected = false; }
    }
    
    memoryStore.stats.greenCoins += QUIZ_REWARD;
    memoryStore.activities.unshift({
      _id: Date.now().toString(),
      title: "Viktorina: to'g'ri javob",
      amount: '+' + QUIZ_REWARD + ' GC',
      type: 'quiz',
      time: new Date()
    });
    
    return res.json({ correct: true, reward: QUIZ_REWARD, greenCoins: memoryStore.stats.greenCoins });
  }
  
  res.json({ correct: false, reward: 0 });
});

// --- Recycling Points ---
app.get('/api/recycling-points', async (req, res) => {
  if (isConnected) {
    try {
      const points = await RecyclingPoint.find();
      return res.json(points.length > 0 ? points : memoryStore.recyclingPoints);
    } catch (e) { isConnected = false; }
  }
  res.json(memoryStore.recyclingPoints);
});

app.post('/api/recycling-points/submit', async (req, res) => {
  const { pointId } = req.body;
  const RECYCLE_REWARD = 50;
  
  if (isConnected) {
    try {
      const stats = await Stats.findOne();
      if (stats) {
        stats.greenCoins += RECYCLE_REWARD;
        await stats.save();
        await Activity.create({ title: 'Chiqindi topshirildi', amount: `+${RECYCLE_REWARD} GC`, type: 'recycle' });
        return res.json({ message: 'Chiqindi topshirildi!', greenCoins: stats.greenCoins, reward: RECYCLE_REWARD });
      }
    } catch (e) { isConnected = false; }
  }
  
  memoryStore.stats.greenCoins += RECYCLE_REWARD;
  memoryStore.activities.unshift({
    _id: Date.now().toString(),
    title: 'Chiqindi topshirildi',
    amount: `+${RECYCLE_REWARD} GC`,
    type: 'recycle',
    time: new Date()
  });
  
  res.json({ message: 'Chiqindi topshirildi! (Mock)', greenCoins: memoryStore.stats.greenCoins, reward: RECYCLE_REWARD });
});

// --- Eco Events ---
app.get('/api/events', async (req, res) => {
  if (isConnected) {
    try {
      const events = await Event.find();
      return res.json(events.length > 0 ? events : memoryStore.events);
    } catch (e) { isConnected = false; }
  }
  res.json(memoryStore.events);
});

app.post('/api/events/create', async (req, res) => {
  const { title, description, date, district } = req.body;
  
  if (isConnected) {
    try {
      const event = await Event.create({
        title,
        description,
        date,
        district,
        participants: [],
        qrCode: `EVT-${Date.now()}`
      });
      return res.status(201).json(event);
    } catch (e) { isConnected = false; }
  }
  
  const newEvent = {
    _id: Date.now().toString(),
    title,
    description,
    date,
    district,
    participants: [],
    qrCode: `EVT-${Date.now()}`
  };
  memoryStore.events.push(newEvent);
  res.status(201).json(newEvent);
});

app.post('/api/events/:id/participate', async (req, res) => {
  const { id } = req.params;
  const PARTICIPATION_REWARD = 25;
  
  if (isConnected) {
    try {
      const event = await Event.findById(id);
      if (!event) return res.status(404).json({ error: 'Tadbir topilmadi' });
      
      const stats = await Stats.findOne();
      if (stats) {
        stats.greenCoins += PARTICIPATION_REWARD;
        await stats.save();
        await Activity.create({ title: `${event.title} ga qatnashildi`, amount: `+${PARTICIPATION_REWARD} GC`, type: 'event' });
        return res.json({ message: 'Qatnashildi!', greenCoins: stats.greenCoins, reward: PARTICIPATION_REWARD });
      }
    } catch (e) { isConnected = false; }
  }
  
  const event = memoryStore.events.find(e => e._id === id);
  if (!event) return res.status(404).json({ error: 'Tadbir topilmadi' });
  
  memoryStore.stats.greenCoins += PARTICIPATION_REWARD;
  memoryStore.activities.unshift({
    _id: Date.now().toString(),
    title: `${event.title} ga qatnashildi`,
    amount: `+${PARTICIPATION_REWARD} GC`,
    type: 'event',
    time: new Date()
  });
  
  res.json({ message: 'Qatnashildi! (Mock)', greenCoins: memoryStore.stats.greenCoins, reward: PARTICIPATION_REWARD });
});

// --- Tree Naming ---
app.post('/api/trees/:id/name', async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  
  if (isConnected) {
    try {
      const tree = await Tree.findById(id);
      if (!tree) return res.status(404).json({ error: 'Daraxt topilmadi' });
      
      tree.name = name;
      await tree.save();
      
      return res.json({ message: 'Ism berildi!', tree });
    } catch (e) { isConnected = false; }
  }
  
  const tree = memoryStore.trees.find(t => t._id === id);
  if (!tree) return res.status(404).json({ error: 'Daraxt topilmadi' });
  
  tree.name = name;
  res.json({ message: 'Ism berildi! (Mock)', tree });
});

app.post('/api/trees/:id/photos', async (req, res) => {
  const { id } = req.params;
  const { photoUrl } = req.body;
  
  if (isConnected) {
    try {
      const tree = await Tree.findById(id);
      if (!tree) return res.status(404).json({ error: 'Daraxt topilmadi' });
      
      if (!tree.photos) tree.photos = [];
      tree.photos.push(photoUrl);
      await tree.save();
      
      return res.json({ message: 'Rasm qo\'shildi!', tree });
    } catch (e) { isConnected = false; }
  }
  
  const tree = memoryStore.trees.find(t => t._id === id);
  if (!tree) return res.status(404).json({ error: 'Daraxt topilmadi' });
  
  if (!tree.photos) tree.photos = [];
  tree.photos.push(photoUrl);
  res.json({ message: 'Rasm qo\'shildi! (Mock)', tree });
});

// --- Carbon Footprint Calculator ---
app.post('/api/carbon-calculator', async (req, res) => {
  const { transportType, transportKm, electricityKwh, wasteKg } = req.body;
  const CO2_PER_TREE = 25;
  
  const transportCO2 = { car: 0.2, bus: 0.1, metro: 0.05, walk: 0 }[transportType] * transportKm || 0;
  const electricityCO2 = electricityKwh * 0.0005;
  const wasteCO2 = wasteKg * 0.002;
  const totalCO2 = transportCO2 + electricityCO2 + wasteCO2;
  const treesNeeded = Math.ceil(totalCO2 / CO2_PER_TREE);
  
  res.json({
    totalCO2: totalCO2.toFixed(2),
    treesNeeded,
    message: `Siz yiliga ${totalCO2.toFixed(1)} tonna CO2 chiqarib yuboryapsiz. O'z uglerod izingizni qoplab uchun ~${treesNeeded} ta daraxt ekishing.`
  });
});

app.get('/', (req, res) => {
  res.send('GreenPay API is running...');
});

app.post('/api/chat', async (req, res) => {
  const { message, history } = req.body;

  if (!groq) {
    return res.json({ 
      reply: "Hozircha AI tizimi ulanmagan. Iltimos, .env fayliga GROQ_API_KEY qo'shing. Lekin men sizga maslahat bera olaman: Daraxt eking!" 
    });
  }

  try {
    const messages = [
      { role: 'system', content: SYSTEM_INSTRUCTION },
      ...(history || []),
      { role: 'user', content: message }
    ];

    const completion = await groq.chat.completions.create({
      messages,
      model: 'llama-3.3-70b-versatile',
    });

    const reply = completion.choices[0]?.message?.content || '';
    res.json({ reply });
  } catch (error) {
    console.error('AI Error:', error);
    res.status(500).json({ error: "AI bilan bog'lanishda xatolik yuz berdi." });
  }
});

const server = app.listen(PORT, () => {
  console.log(`🚀 Server ${PORT}-portda ishga tushdi`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} allaqachon band.`);
  }
});

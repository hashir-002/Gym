import 'dotenv/config';
import { createServer } from 'node:http';
import express from 'express';
import cors from 'cors';
import { connectDatabase } from './src/config/db.js';
import { createSocketServer } from './src/realtime/socket.js';
import authRoutes from './src/routes/authRoutes.js';
import adminRoutes from './src/routes/adminRoutes/allRoutes.js';
import profileRoutes from './src/routes/userRoutes/profileRoutes.js';
import exerciseRoutes from './src/routes/userRoutes/exerciseRoutes.js';
import dietRoutes from './src/routes/userRoutes/dietRoute.js';
import counselingRoutes from './src/routes/userRoutes/counselingRoutes.js';
import expertCounselingRoutes from './src/routes/expertRoutes/counselingRoutes.js';

const app = express();
const httpServer = createServer(app);
app.set('io', createSocketServer(httpServer));
app.use(cors());
app.use(express.json());
app.use(authRoutes);
app.use('/admin', adminRoutes);
app.use('/user', profileRoutes);
app.use('/user', exerciseRoutes);
app.use('/user', dietRoutes);
app.use('/user', counselingRoutes);
app.use('/expert', expertCounselingRoutes);

httpServer.listen(process.env.PORT || 5000, () => console.log(`Server listening on ${process.env.PORT || 5000}`));

async function connectWithRetry() {
  try {
    await connectDatabase();
  } catch (error) {
    console.error('Database connection failed:', error.message);
    setTimeout(connectWithRetry, 30000);
  }
}

connectWithRetry();

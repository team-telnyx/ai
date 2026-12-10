import express from 'express';
import { voice } from './routes/voice.js';

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use('/voice', voice);
app.listen(process.env.PORT || 3000);

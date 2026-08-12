const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const csv = require('csv-parser');

// Puppeteer Stealth Setup
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

const Job = require('./models/Job'); 

const app = express();

// Middleware
app.use(express.json());
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// MongoDB Connection

// MongoDB Connection
const mongoUri = 'mongodb://localhost:27017/jobTrackerDB'; // Changed the name slightly so it creates a dedicated DB for this app

mongoose.connect(mongoUri, {   
    tls: false,
    serverSelectionTimeoutMS: 30000, 
});

const db = mongoose.connection;
db.on('error', console.error.bind(console, 'connection error:'));
db.once('open', function() {
    console.log('Connected to MongoDB locally!');
});

// Helper: Scan CSVs
async function syncJobsFromCsv() {
    const csvDir = path.join(__dirname, 'csv');
    if (!fs.existsSync(csvDir)) return;

    const files = fs.readdirSync(csvDir).filter(f => f.endsWith('.csv'));
    const uniqueJobs = new Map();

    for (const file of files) {
        const results = await new Promise((resolve, reject) => {
            const rows = [];
            fs.createReadStream(path.join(csvDir, file))
                .pipe(csv())
                .on('data', (data) => rows.push(data))
                .on('end', () => resolve(rows))
                .on('error', reject);
        });

        for (const row of results) {
            // Assumes headers in CSV are "Title" and "URL"
            if (row.URL && !uniqueJobs.has(row.URL)) {
                uniqueJobs.set(row.URL, { title: row.Title, url: row.URL });
            }
        }
    }

    for (const [url, jobData] of uniqueJobs.entries()) {
        await Job.updateOne(
            { url: url },
            { $setOnInsert: { title: jobData.title, url: url } },
            { upsert: true }
        );
    }
}

// Routes
app.get('/jobs', async (req, res) => {
    try {
        await syncJobsFromCsv();
        // Fetch all jobs, sorting alphabetically by URL
        const jobs = await Job.find({})
            .collation({ locale: 'en', strength: 2 })
            .sort({ url: 1 }); 
        
        res.render('jobs', { jobs }); 
    } catch (error) {
        console.error(error);
        res.status(500).send("Error loading jobs");
    }
});

app.post('/jobs/update/:id', async (req, res) => {
    try {
        const { applied, rejected, description } = req.body;
        const updateData = {};
        
        if (applied !== undefined) updateData.applied = applied;
        if (rejected !== undefined) updateData.rejected = rejected;
        if (description !== undefined) updateData.description = description;

        await Job.findByIdAndUpdate(req.params.id, updateData);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/jobs/scrape/:id', async (req, res) => {
    let browser;
    try {
        const job = await Job.findById(req.params.id);
        if (!job) return res.status(404).json({ error: "Job not found" });

        browser = await puppeteer.launch({ headless: "new" });
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36');

        await page.goto(job.url, { waitUntil: 'networkidle2', timeout: 60000 });
        const html = await page.content();
        await browser.close();
        
        const noScripts = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
                              .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ');
        const lineFormatted = noScripts.replace(/<\/?(?:div|p|li|br|h[1-6]|ul|ol|tr|td)[^>]*>/gi, '\n');
        const lines = lineFormatted.replace(/<[^>]+>/g, ' ')
                                   .split('\n')
                                   .map(line => line.replace(/\s+/g, ' ').trim())
                                   .filter(line => line.length > 0);

        const uniqueDigitMatches = new Set();
        const uniqueGeneralMatches = new Set();
        const regex4Words = /((?:\S+\s+){0,4}experience(?:\s+\S+){0,4})/gi;
        const regexDigitExp = /\d+.*?experience/i;

        for (const line of lines) {
            if (regexDigitExp.test(line)) {
                uniqueDigitMatches.add(line.length > 150 ? line.substring(0, 150) + '...' : line);
            } else {
                let match;
                while ((match = regex4Words.exec(line)) !== null) {
                    uniqueGeneralMatches.add(match[0]);
                }
            }
        }

        const snippetsArray = [...uniqueDigitMatches, ...uniqueGeneralMatches];
        job.experienceSnippets = snippetsArray;
        await job.save();

        res.json({ success: true, snippets: snippetsArray });
    } catch (error) {
        if (browser) await browser.close();
        res.status(500).json({ success: false, error: "Blocked, timed out, or unreachable." });
    }
});

// Start Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}/jobs`);
});
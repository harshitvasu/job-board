const mongoose = require('mongoose');

const jobSchema = new mongoose.Schema({
    title: String,
    url: { type: String, unique: true },
    applied: { type: Boolean, default: false },
    rejected: { type: Boolean, default: false },
    description: { type: String, default: '' },
    experienceSnippets: { type: [String], default: [] }
});

module.exports = mongoose.model('Job', jobSchema);
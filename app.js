import express from 'express';
// Import mysql
import mysql2 from 'mysql2';

// Import .env
import dotenv from 'dotenv';
dotenv.config();

// Import express-session
import session from 'express-session';

// city and state data
import { getCitiesOfState, getStatesOfCountry } from '@countrystatecity/countries';

// Create a connection pool for sql
const pool = mysql2.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT
}).promise();

const app = express();
const PORT = 3010;

app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 }
}));

app.use(express.static(`public`));
//Allow access of form data from req.body
app.use(express.urlencoded({extended: true}));
//set view engine to ejs
app.set('view engine', 'ejs');

// Function to assist hiding the admin and add-job page
function requireLogin(req, res, next) {
    if (req.session.loggedIn) {
        next();
    } else {
        res.redirect('/login');
    }
}

// Function to pass login status to all views
function passLoginStatus(req, res, next) {
    res.locals.loggedIn = req.session.loggedIn || false;
    next();
}

// Pass the function to each view
app.use(passLoginStatus);


app.get('/', (req, res) =>{
    res.render('home');
});

//trades route
app.get('/trades', (req, res) => {
    res.render('trades');
})

app.get('/login', (req, res) =>{
    res.render('login', { error: null, 
                          username: '',
                          password: ''
                        });
});

app.post('/login', (req, res) => {
 
    // Get the values the user typed into the form
    const username = req.body.username;
    const password = req.body.password;
 
    // Compare them to the username and password stored in .env
    if (username === process.env.ADMIN_USER &&
        password === process.env.ADMIN_PASSWORD) {
 
        // Correct! Remember that this user is logged in
        req.session.loggedIn = true;
 
        // Send them to the admin page
        res.redirect('/add-job');
    } else {
        // Wrong username or password - show the form again with an error
        // Note: we don't say WHICH one was wrong. That would give an
        // attacker a hint (e.g., "the username is right, keep guessing").
        res.render('login', { error: 'Invalid username or password.',
                                     username: username,
                                     password: password
         });
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.redirect('/');
    });
});

app.get('/add-job', requireLogin, async(req, res) =>{
    try{
        const states = await getStatesOfCountry('US');
        const [trades] = await pool.query('SELECT name FROM trades ORDER BY name ASC');
    
        //give all states data first. cities will be loaded dynamically.
        res.render('add-job', { states });
    } catch(err) {
        console.error('Error fetching states:', err.message);
        res.render('add-job', { states: [], trades: [] });
    }

});

//route to get cities dynamically. 
app.get('/cities/:state', async (req, res) => {
    const cities = await getCitiesOfState('US', req.params.state);
    res.json(cities);
});

//show city only once state has been chosen to populate data needed


app.post('/add-job-summary', requireLogin, async(req, res) =>{
    const job = req.body;

    job.timestamp = new Date();

    //job location
    const state = job['job-state'];
    const city = job['job-city'];
    job['job-location'] = `${city}, ${state}`;

    console.log(job);

    //internship logic. turn it into boolean
    if (job['is_internship'] == 'internship') {
        job['is_internship'] = true;
    } else {
        job['is_internship'] = false;
    }

    // Define SQL query to INSERT the new job. TODO: DROP: jobage, isecpired.
    const sql = `INSERT INTO jobs (trade, \`job-title\`, \`company-name\`, \`job-desc\`, \`job-type\`, is_internship,
        \`end-date\`, \`job-location\`, \`job-link\`, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    // Create an array of parameters from job data.
    const params = [
        job.trade,
        job['job-title'],
        job['company-name'],
        job['job-desc'],
        job['job-type'] || null,
        job['is_internship'],
        job['end-date'],
        job['job-location'],
        job['job-link'],
        job.timestamp
    ];

    // Execute the query
    const [result] = await pool.execute(sql, params);

    // Get the ID from the newly inserted row
    job.id = result.insertId;
    console.log("A new row was inserted with ID " + job.id);

    res.render('add-job-summary', {job});
});

app.get('/add-job-summary', requireLogin, (req, res) => {
    res.redirect('/add-job');
});

const loginInfo = [];

app.get('/admin', requireLogin, async(req, res) =>{

    try {
        const [jobs] = await pool.query('SELECT * FROM jobs ORDER BY timestamp DESC');
        console.log(jobs);
        
        res.render('admin', {jobs});
    } catch(err) {
        console.error('Database error ', err);
        res.status(500).send('Database error occurred.')
    }

});

app.get('/job-board', async(req,res) =>{
    //get selected trade from home page and route to job-board w needed info
    const selectedTrade = req.query.trade;

    try {
        const [jobs] = await pool.query('SELECT * FROM jobs ORDER BY timestamp DESC');
        const [trades] = await pool.query('SELECT name FROM trades ORDER BY name ASC');

        res.render('job-board', {selectedTrade, jobs, trades});
    } catch(err) {
        console.error('Database error ', err);
        res.status(500).send('Database error occurred.')
    }

})

app.listen(PORT, () =>{
    console.log(`Server is running at: http://localhost:${PORT}`);
});
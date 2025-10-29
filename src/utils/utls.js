const mysql = require("mysql");
const chalk = require("chalk");

function createDatabasePool() {
    const poolConfig = {
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: 'gta',
    };

    const pool = mysql.createPool(poolConfig);

    pool.getConnection((err, connection) => {
        if (err) {
            console.error(
                chalk.white(`[${chalk.red("ERROR")}] ${chalk.white("- Unable to connect to MySQL:")} ${chalk.yellow(err.message)}`)
            );
        } else {
            // console.log(
            //     chalk.white(`[${chalk.green("SUCCESS")}] ${chalk.white("- Connected to MySQL!")}`)
            // );
            connection.release();
        }
    });

    return pool;
}

function queryDatabase(query, params = []) {
    return new Promise((resolve, reject) => {
        pool.query(query, params, (err, results) => (err ? reject(err) : resolve(results)));
    });
}

function formatExactTime(date) {
    return date
        ? new Intl.DateTimeFormat('en-US', {
              dateStyle: 'full',
              timeStyle: 'short',
          }).format(new Date(date))
        : 'Unknown';
}

function generatePrivateCrewCode() {
    const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let code = '';
    for (let i = 0; i < 12; i++) {
        code += characters.charAt(Math.floor(Math.random() * characters.length));
    }
    return code;
}


const pool = createDatabasePool();

module.exports = {
    pool,
    queryDatabase,
    formatExactTime,
    generatePrivateCrewCode
};
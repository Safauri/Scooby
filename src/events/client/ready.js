const { ActivityType, Events } = require('discord.js');
const { queryDatabase } = require('../../utils/utls');
const chalk = require('chalk');

module.exports = {
    name: Events.ClientReady,
    once: true,
    async execute(client) {
        console.log(chalk.white(`[CLIENT] - Connected to ${chalk.green(client.user.username)}, in ${chalk.yellow(client.guilds.cache.size)} guild(s)`));

        const platforms = { xbox360: 'X360', ps3: 'PS3' };
        const updatePresence = async () => {
            try {
                const rows = await queryDatabase(`
                    SELECT platform_name, COUNT(*) AS playerCount
                    FROM members
                    WHERE last_online > NOW() - INTERVAL 2 MINUTE
                    GROUP BY platform_name
                `);

                const counts = { X360: 0, PS3: 0 };
                for (const { platform_name, playerCount } of rows) {
                    const key = platforms[platform_name.toLowerCase()];
                    key ? counts[key] = playerCount : console.warn(chalk.yellow(`[WARNING] Unknown platform: ${platform_name}`));
                }

                client.user.setPresence({
                    status: 'dnd',
                    activities: [{
                        name: `| X360: ${counts.X360} | PS3: ${counts.PS3}`,
                        type: ActivityType.Watching
                    }]
                });
            } catch (err) {
                console.error(chalk.red('Presence update failed:'), err);
            }
        };

        updatePresence();
        setInterval(updatePresence, 60000);
    },
};
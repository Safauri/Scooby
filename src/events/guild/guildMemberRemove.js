const { Events, WebhookClient, EmbedBuilder } = require('discord.js');
const { queryDatabase } = require('../../utils/utls');
const webhookClient = new WebhookClient({ url: process.env.WEBHOOK_URL });

module.exports = {
    name: Events.GuildMemberRemove,
    async execute(member) {
        try {
            const discordId = member.id;
            const [crew] = await queryDatabase(
                'SELECT crew_id, crew_tag FROM crews WHERE crew_owner = ?',
                [discordId]
            );
            if (!crew) return;

            const { crew_id, crew_tag } = crew;
            await Promise.all([
                queryDatabase('DELETE FROM crews WHERE crew_id = ?', [crew_id]),
                queryDatabase('UPDATE members SET crew_tag = "127", crew_id = 68330145 WHERE crew_tag = ?', [crew_tag])
            ]);

            const role = member.guild.roles.cache.find(r => r.name === crew_tag);
            if (role) await role.delete();

            await webhookClient.send({
                embeds: [new EmbedBuilder()
                    .setColor('Red')
                    .setTitle('Crew Deleted')
                    .setDescription(`The crew with the tag **${crew_tag}** was deleted because the owner <@${discordId}> left the server.`)
                    .setFooter({ text: 'Guild Member Remove' })
                    .setTimestamp()]
            });
        } catch (err) {
            console.error('[GUILD MEMBER REMOVE] Crew deletion error:', err);
        }
    }
};
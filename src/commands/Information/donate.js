const {
    SlashCommandBuilder,
    EmbedBuilder,
    MessageFlags
} = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('donate')
        .setDescription('Support us through Cash App (optional)')
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        try {
            const embed = new EmbedBuilder()
                .setColor('Red')
                .setTitle('💵 Support Us (Only if you want to)!')
                .setThumbnail(process.env.LOGO)
                .setDescription([
                    'We’re incredibly grateful for any support you can offer, but there’s absolutely no pressure to donate!',
                    '',
                    'The four of us work hard to bring you amazing experiences. 1.27 devs below:',
                    '',
                    '**💎 Deviant:** [Donate Here](https://cash.app/$OnlyDeviant)',
                    '**💎 Dread:** [Donate Here](https://cash.app/$Dreadlol)',
                    '**🐙 Avieah:** [Donate Here](https://cash.app/$ImJcMs)',
                    '',
                    'Every contribution is optional and deeply appreciated. Thank you for supporting our team! ❤️'
                ].join('\n'))
                .setFooter({
                    text: 'Thank you for supporting our team!',
                    iconURL: process.env.LOGO
                })
                .setTimestamp();

            await interaction.reply({
                embeds: [embed],
                flags: MessageFlags.Ephemeral
            });
        } catch (err) {
            console.error('[DONATE COMMAND] Error:', err);
            await interaction.reply({
                content: '⚠️ Oops! Something went wrong. Please try again later.',
                flags: MessageFlags.Ephemeral
            });
        }
    }
};
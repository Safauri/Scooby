const {
    SlashCommandBuilder,
    EmbedBuilder,
    MessageFlags
} = require('discord.js');
const { queryDatabase } = require('../../utils/utls');
const crypto = require('crypto');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('link')
        .setDescription('Link your name for verification.')
        .addStringOption(option =>
            option.setName('name')
                .setDescription('Link your Gamertag/PSN')
                .setRequired(true)
        )
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        const gamertag = interaction.options.getString('name');
        const discordId = interaction.user.id;

        try {
            const [existingLink] = await queryDatabase(
                'SELECT discordid FROM members WHERE discordid = ?',
                [discordId]
            );
            if (existingLink) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setColor('Red')
                        .setTitle('❌ Account Already Linked')
                        .setDescription('Your Discord account is already linked to a gamertag. Contact support if this is incorrect.')
                        .setFooter({ text: 'Link Command' })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            const [member] = await queryDatabase(
                'SELECT gamertag FROM members WHERE gamertag = ?',
                [gamertag]
            );
            if (!member) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setColor('Red')
                        .setTitle('❌ Gamertag Not Found')
                        .setDescription('Launch GTA with your Xbox profile and try `/link <gamertag>` again.')
                        .setFooter({ text: 'Link Command' })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            const verificationCode = crypto.randomBytes(6).toString('hex').toUpperCase();
            await queryDatabase(
                'UPDATE members SET discordcode = ?, discordid = ? WHERE gamertag = ?',
                [verificationCode, discordId, gamertag]
            );

            return interaction.reply({
                embeds: [new EmbedBuilder()
                    .setColor('Green')
                    .setThumbnail(process.env.LOGO)
                    .setTitle('✅ Gamertag Linked Successfully!')
                    .setDescription(`🎉 Your verification code: **${verificationCode}**\nUse the code with \`/verify\` to complete the process.`)
                    .setFooter({ text: 'Link Command' })
                    .setTimestamp()
                ],
                flags: MessageFlags.Ephemeral
            });

        } catch (err) {
            console.error('[LINK COMMAND] Error:', err);
            return interaction.reply({
                content: '❌ An error occurred. Please try again later.',
                flags: MessageFlags.Ephemeral
            });
        }
    }
};
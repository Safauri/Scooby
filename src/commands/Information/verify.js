const {
    SlashCommandBuilder,
    EmbedBuilder,
    MessageFlags,
    WebhookClient
} = require('discord.js');
const { queryDatabase } = require('../../utils/utls');

const uve = new WebhookClient({ url: process.env.WEBHOOK_URL });

module.exports = {
    data: new SlashCommandBuilder()
        .setName('verify')
        .setDescription('Verify your gamertag using the verification code.')
        .addStringOption(option =>
            option.setName('code')
                .setDescription('The verification code you received.')
                .setRequired(true)
        )
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        const code = interaction.options.getString('code');
        const discordId = interaction.user.id;

        try {
            const [member] = await queryDatabase(
                'SELECT * FROM members WHERE discordcode = ?',
                [code]
            );

            if (!member) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setColor('Red')
                        .setTitle('Invalid Verification Code')
                        .setDescription('❌ The code you entered is not valid. Please try again.')
                        .setFooter({ text: 'Verify Command' })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            await queryDatabase(
                'UPDATE members SET linkdiscord = 1, discordid = ? WHERE discordcode = ?',
                [discordId, code]
            );

            uve.send({
                embeds: [new EmbedBuilder()
                    .setColor('Red')
                    .setTitle('🎉 New Verification')
                    .setDescription(`**Gamertag:** ${member.gamertag}\n**Discord ID:** <@${discordId}>`)
                    .setFooter({ text: 'Verification Log' })
                    .setTimestamp()
                ]
            });

            return interaction.reply({
                embeds: [new EmbedBuilder()
                    .setColor('Green')
                    .setThumbnail(process.env.LOGO)
                    .setTitle('Verification Successful')
                    .setDescription(`🎉 Gamertag: **${member.gamertag}** has been successfully linked.`)
                    .setFooter({ text: 'Verify Command' })
                    .setTimestamp()
                ],
                flags: MessageFlags.Ephemeral
            });

        } catch (err) {
            console.error('[VERIFY COMMAND] Error:', err);
            return interaction.reply({
                content: '❌ An error occurred while processing your verification. Please try again later.',
                flags: MessageFlags.Ephemeral
            });
        }
    }
};
const { SlashCommandBuilder, EmbedBuilder, MessageFlags, WebhookClient } = require('discord.js');
const { queryDatabase } = require('../../utils/utls');

const ALLOWED_FILE_TYPES = ['.png', '.jpeg', '.webp', '.jpg'];
const WEBHOOK_URL = process.env.WEBHOOK_URL;
const webhookClient = new WebhookClient({ url: WEBHOOK_URL });

module.exports = {
    data: new SlashCommandBuilder()
        .setName('crewicon')
        .setDescription('Update the Icon for your crew role automatically.')
        .addAttachmentOption(option =>
            option.setName('file')
                .setDescription('Attach the new crew Icon.')
                .setRequired(true)
        )
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        try {
            const { user, guild, options } = interaction;
            const file = options.getAttachment('file');

            if (!file) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle('No File Attached')
                        .setDescription('Please upload a valid image!')
                        .setColor('Red')
                        .setFooter({ text: 'Crew Management System' })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            if (guild.premiumTier < 2) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle('Server Boost Required')
                        .setDescription('Role icons require **Server Boost Level 2** or higher.')
                        .setColor('Red')
                        .setFooter({ text: 'Crew Management System' })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            const fileExtension = `.${file.name.split('.').pop().toLowerCase()}`;
            if (!ALLOWED_FILE_TYPES.includes(fileExtension)) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle('Invalid File Type')
                        .setDescription(`Allowed types: ${ALLOWED_FILE_TYPES.join(', ')}`)
                        .setColor('Red')
                        .setFooter({ text: 'Crew Management System' })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            const [crewResult] = await queryDatabase(
                'SELECT crew_tag FROM crews WHERE crew_owner = ?', [user.id]
            );

            if (!crewResult?.crew_tag) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle('Crew Not Found')
                        .setDescription('You do not own a crew!')
                        .setColor('Red')
                        .setFooter({ text: 'Crew Management System' })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            const crewRole = guild.roles.cache.find(role => role.name === crewResult.crew_tag);
            if (!crewRole) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle('Crew Role Not Found')
                        .setDescription(`Your crew role (**${crewResult.crew_tag}**) could not be found in the server!`)
                        .setColor('Red')
                        .setFooter({ text: 'Crew Management System' })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            await crewRole.setIcon(file.url);

            interaction.reply({
                embeds: [new EmbedBuilder()
                    .setTitle('Crew Icon Updated')
                    .setDescription(`Your crew icon for **${crewRole.name}** has been successfully updated!`)
                    .setColor('Green')
                    .setFooter({ text: 'Crew Management System' })
                    .setTimestamp()
                ],
                flags: MessageFlags.Ephemeral
            });

            webhookClient.send({
                embeds: [new EmbedBuilder()
                    .setTitle('Crew Icon Updated')
                    .setDescription(`**Crew:** ${crewRole.name}\n**Updated by:** ${user.username}\n**File:** ${file.name}`)
                    .setColor('Red')
                    .setFooter({ text: 'Crew Management System' })
                    .setTimestamp()
                ]
            });

        } catch (error) {
            interaction.reply({
                embeds: [new EmbedBuilder()
                    .setTitle('Error Updating Crew Icon')
                    .setDescription('❌ An error occurred while processing your request. Please try again later.')
                    .setColor('Red')
                    .setFooter({ text: 'Crew Management System' })
                    .setTimestamp()
                ],
                flags: MessageFlags.Ephemeral
            });

            console.error('Error updating crew emblem:', error);
        }
    }
};
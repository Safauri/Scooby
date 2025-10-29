const {
    SlashCommandBuilder, EmbedBuilder, MessageFlags, WebhookClient
} = require('discord.js');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { execSync } = require('child_process');
const { queryDatabase } = require('../../utils/utls');

const CONFIG = {
    MAX_FILE_SIZE: 64 * 1024,
    ALLOWED_FILE_TYPES: ['.png', '.jpeg', '.webp', '.jpg'],
    EMBLEM_DIR: "/home/gta2/bin/crews/",
    COMPRESSONATOR: "/usr/local/bin/compressonatorcli/compressonatorcli",
    WEBHOOK_URL: process.env.WEBHOOK_URL
};

const uve = new WebhookClient({ url: CONFIG.WEBHOOK_URL });

module.exports = {
    data: new SlashCommandBuilder()
        .setName('crewemblem')
        .setDescription('Update your crew emblem.')
        .addAttachmentOption(opt =>
            opt.setName('file').setDescription('Attach emblem.').setRequired(true)
        )
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const file = interaction.options.getAttachment('file');
        const ext = path.extname(file?.name || '').toLowerCase();

        const crewData = await queryDatabase('SELECT crew_id FROM crews WHERE crew_owner = ?', [interaction.user.id]);
        const crewId = crewData?.[0]?.crew_id;
        if (!file || file.size > CONFIG.MAX_FILE_SIZE || !CONFIG.ALLOWED_FILE_TYPES.includes(ext))
            return interaction.editReply({
                embeds: [new EmbedBuilder()
                    .setTitle('❌ Invalid File')
                    .setDescription(!file ? 'Attach an image file.' : file.size > CONFIG.MAX_FILE_SIZE ? 'File exceeds 64KB!' : `Allowed: ${CONFIG.ALLOWED_FILE_TYPES.join(', ')}`)
                    .setColor('Red')],
                flags: MessageFlags.Ephemeral
            });

        if (!crewId)
            return interaction.editReply({
                embeds: [new EmbedBuilder()
                    .setTitle('❌ No Crew Found')
                    .setDescription('You must be a crew owner to update the emblem.')
                    .setColor('Red')],
                flags: MessageFlags.Ephemeral
            });

        const emblemDir = path.join(CONFIG.EMBLEM_DIR, crewId);
        const tempPng = path.join(emblemDir, `emblem_128.png`);
        const finalDds = path.join(emblemDir, `emblem_128.dds`);

        fs.mkdirSync(emblemDir, { recursive: true });
        fs.readdirSync(emblemDir)
            .filter(f => f.startsWith('emblem_128'))
            .forEach(f => fs.unlinkSync(path.join(emblemDir, f)));

        const imageBuffer = await fetch(file.url).then(res => res.buffer());
        const convertedBuffer = await sharp(imageBuffer).toFormat('png').toBuffer();
        fs.writeFileSync(tempPng, convertedBuffer);

        try {
            execSync(`${CONFIG.COMPRESSONATOR} -fd BC3 ${tempPng} ${finalDds}`, { encoding: 'utf-8' });
        } catch (err) {
            console.error('[Compression Error]', err.stderr?.toString() || err);
            return interaction.editReply({
                content: '❌ Error compressing emblem.',
                ephemeral: true
            });
        }

        fs.unlinkSync(tempPng);

        await uve.send({
            embeds: [new EmbedBuilder()
                .setTitle('New Crew Emblem Uploaded')
                .setDescription(`Updated by **${interaction.user.username}**`)
                .setColor('Green')]
        });

        return interaction.editReply({
            embeds: [new EmbedBuilder()
                .setTitle('✅ Crew Emblem Updated')
                .setColor('Green')],
            flags: MessageFlags.Ephemeral
        });
    }
};
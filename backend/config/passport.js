const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { findUserByGoogleId, createUserFromGoogle } = require('../models/User');

// =============================================================================
// TODO 1: Configuration de la stratégie Google OAuth 2.0
// =============================================================================
// Instructions:
// 1. Importer GoogleStrategy depuis 'passport-google-oauth20'
// 2. Configurer passport.use() avec new GoogleStrategy()
// 3. Options à passer :
//    - clientID: process.env.GOOGLE_CLIENT_ID
//    - clientSecret: process.env.GOOGLE_CLIENT_SECRET
//    - callbackURL: process.env.GOOGLE_CALLBACK_URL
//    - passReqToCallback: true (pour accéder à req.app.locals.db)
// 4. Fonction callback async (req, accessToken, refreshToken, profile, done) :
//    a. Récupérer db depuis req.app.locals.db
//    b. Chercher l'utilisateur par googleId (profile.id) avec findUserByGoogleId()
//    c. Si l'utilisateur n'existe pas, le créer avec createUserFromGoogle()
//       - googleId: profile.id
//       - email: profile.emails[0].value
//       - name: profile.displayName
//       - picture: profile.photos[0].value
//    d. Appeler done(null, user) pour retourner l'utilisateur
//    e. En cas d'erreur, appeler done(error, null)
//
// Documentation : https://www.passportjs.org/packages/passport-google-oauth20/
// =============================================================================

// TODO 1: Votre code ici
// Configuration de la stratégie Google
passport.use(
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            callbackURL: process.env.GOOGLE_CALLBACK_URL,
            passReqToCallback: true
        },
        async (req, accessToken, refreshToken, profile, done) => {
            try {
                // 1. Chercher si l'utilisateur existe déjà (par googleId)
                const db = req.app.locals.db; // Accès à MongoDB
                let user = await findUserByGoogleId(db, profile.id);
                // 2. Si l'utilisateur n'existe pas, le créer
                if (!user) {
                    user = await createUserFromGoogle(db, {
                        googleId: profile.id,
                        email: profile.emails[0].value,
                        name: profile.displayName,
                        picture: profile.photos[0].value,
                    });
                }
                // 3. Retourner l'utilisateur (Passport le mettra dans req.user)
                done(null, user);
            } catch (error) {
                done(error, null);
            }
        }
    )
);

// Configuration de la stratégie Discord
const OAuth2Strategy = require('passport-oauth2');

passport.use('discord', new OAuth2Strategy({
    authorizationURL: 'https://discord.com/api/oauth2/authorize',
    tokenURL: 'https://discord.com/api/oauth2/token',
    clientID: process.env.DISCORD_CLIENT_ID,
    clientSecret: process.env.DISCORD_CLIENT_SECRET,
    callbackURL: process.env.DISCORD_CALLBACK_URL,
    scope: ['identify', 'email'],
    scopeSeparator: ' ',
    passReqToCallback: true
}, async (req, accessToken, refreshToken, profile, done) => {
    try {
        // En OAuth2 générique, le profil n'est pas récupéré automatiquement
        // Il faut aller le chercher manuellement avec l'accessToken
        const userResponse = await fetch('https://discord.com/api/users/@me', {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        });
        const userProfile = await userResponse.json();

        // Normaliser le profil pour qu'il ressemble à ce qu'on attend
        // Discord retourne id, username, discriminator, avatar, email (si scope email)
        const profileData = {
            id: userProfile.id,
            username: userProfile.username,
            email: userProfile.email,
            avatar: userProfile.avatar,
            discriminator: userProfile.discriminator
        };

        const db = req.app.locals.db;
        const { findUserByDiscordId, createUserFromDiscord } = require('../models/User');

        let user = await findUserByDiscordId(db, profileData.id);

        if (!user) {
            user = await createUserFromDiscord(db, {
                discordId: profileData.id,
                email: profileData.email,
                name: profileData.username, // Ou `${profileData.username}#${profileData.discriminator}`
                avatar: profileData.avatar, // https://cdn.discordapp.com/avatars/{user_id}/{user_avatar}.png
                discordData: profileData
            });
        }

        done(null, user);
    } catch (error) {
        done(error, null);
    }
}));

// Configuration de la stratégie GitHub
const GitHubStrategy = require('passport-github2').Strategy;

passport.use(new GitHubStrategy({
    clientID: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
    callbackURL: process.env.GITHUB_CALLBACK_URL,
    passReqToCallback: true
}, async (req, accessToken, refreshToken, profile, done) => {
    try {
        const db = req.app.locals.db;
        const { findUserByGitHubId, createUserFromGitHub } = require('../models/User');

        let user = await findUserByGitHubId(db, profile.id);

        if (!user) {
            let email = null;

            // Tentative de récupération de l'email depuis le profil
            if (profile.emails && profile.emails.length > 0) {
                email = profile.emails[0].value;
            }

            // Si pas d'email (cas fréquent si email privé sur GitHub), on le cherche via l'API
            if (!email) {
                try {
                    const emailsResponse = await fetch('https://api.github.com/user/emails', {
                        headers: {
                            'Authorization': `Bearer ${accessToken}`,
                            'User-Agent': 'oauth-jwt-demo'
                        }
                    });

                    if (emailsResponse.ok) {
                        const emails = await emailsResponse.json();
                        // On cherche l'email primaire et vérifié
                        const primaryEmail = emails.find(e => e.primary && e.verified) || emails[0];
                        if (primaryEmail) {
                            email = primaryEmail.email;
                        }
                    }
                } catch (err) {
                    console.error('Erreur récupération email GitHub:', err);
                }
            }

            user = await createUserFromGitHub(db, {
                githubId: profile.id,
                email: email,
                name: profile.displayName || profile.username,
                avatar: profile.photos && profile.photos.length > 0 ? profile.photos[0].value : null,
                githubData: profile._json
            });
        }
        return done(null, user);
    } catch (error) {
        return done(error, null);
    }
}));

// ⚠️ PAS de serializeUser/deserializeUser car on utilise JWT (stateless)
// Ces fonctions sont uniquement pour les sessions

module.exports = passport;

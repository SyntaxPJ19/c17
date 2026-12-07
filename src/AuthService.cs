using System;
using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;

namespace C17App
{
    public class UserSession
    {
        public string Token { get; set; }
        public UserAccount User { get; set; }
        public DateTime ExpiresAt { get; set; }
    }

    public static class AuthService
    {
        private static readonly ConcurrentDictionary<string, UserSession> _sessions = new ConcurrentDictionary<string, UserSession>();
        private const int SessionDurationHours = 12;

        public static string HashPassword(string password)
        {
            if (string.IsNullOrEmpty(password)) password = "";
            byte[] saltBytes = new byte[16];
            using (var rng = new RNGCryptoServiceProvider())
            {
                rng.GetBytes(saltBytes);
            }
            string salt = Convert.ToBase64String(saltBytes);

            using (var pbkdf2 = new Rfc2898DeriveBytes(password, saltBytes, 10000))
            {
                byte[] hash = pbkdf2.GetBytes(32);
                string hashString = Convert.ToBase64String(hash);
                return salt + ":" + hashString;
            }
        }

        public static bool VerifyPassword(string password, string storedHash)
        {
            if (string.IsNullOrEmpty(storedHash) || !storedHash.Contains(":")) return false;
            string[] parts = storedHash.Split(':');
            if (parts.Length != 2) return false;

            byte[] saltBytes = Convert.FromBase64String(parts[0]);
            string expectedHash = parts[1];

            using (var pbkdf2 = new Rfc2898DeriveBytes(password ?? "", saltBytes, 10000))
            {
                byte[] hash = pbkdf2.GetBytes(32);
                string actualHash = Convert.ToBase64String(hash);
                return actualHash == expectedHash;
            }
        }

        public static UserSession CreateSession(UserAccount user)
        {
            string token = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
            var session = new UserSession
            {
                Token = token,
                User = user,
                ExpiresAt = DateTime.UtcNow.AddHours(SessionDurationHours)
            };
            _sessions[token] = session;
            return session;
        }

        public static UserAccount ValidateToken(string token)
        {
            if (string.IsNullOrEmpty(token)) return null;
            UserSession session;
            if (_sessions.TryGetValue(token, out session))
            {
                if (DateTime.UtcNow > session.ExpiresAt)
                {
                    UserSession removed;
                    _sessions.TryRemove(token, out removed);
                    return null;
                }
                // Refresh sliding expiry
                session.ExpiresAt = DateTime.UtcNow.AddHours(SessionDurationHours);
                return session.User;
            }
            return null;
        }

        public static void InvalidateSession(string token)
        {
            if (!string.IsNullOrEmpty(token))
            {
                UserSession removed;
                _sessions.TryRemove(token, out removed);
            }
        }
    }
}

import 'dart:convert';

/// The authenticated user, mirroring the backend `User` row (minus
/// password_hash — the API never sends it). See backend/src/types/index.ts.
class AuthUser {
  const AuthUser({
    required this.userId,
    required this.username,
    required this.email,
    required this.role,
    this.fullName,
    this.matricNo,
    this.phone,
  });

  final String userId;
  final String username;
  final String email;
  final String role;

  // Added later from the profile screen, so all three can be null.
  final String? fullName;
  final String? matricNo;
  final String? phone;

  /// The full name once given, otherwise the username.
  String get displayName => fullName ?? username;

  /// For the greeting: the first word of [displayName].
  String get shortName => displayName.split(RegExp(r'\s+')).first;

  /// Up to two letters for the avatar circle.
  String get initials => displayName
      .split(RegExp(r'\s+'))
      .where((word) => word.isNotEmpty)
      .take(2)
      .map((word) => word[0])
      .join()
      .toUpperCase();

  /// True until the user has added their name; the profile screen then invites
  /// them to. A matric number isn't required: not every user is a student.
  bool get needsProfile => fullName == null;

  factory AuthUser.fromJson(Map<String, dynamic> json) => AuthUser(
        userId: json['user_id'] as String,
        username: json['username'] as String,
        email: (json['email'] as String?) ?? '',
        role: (json['role'] as String?) ?? 'user',
        fullName: json['full_name'] as String?,
        matricNo: json['matric_no'] as String?,
        phone: json['phone'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'user_id': userId,
        'username': username,
        'email': email,
        'role': role,
        'full_name': fullName,
        'matric_no': matricNo,
        'phone': phone,
      };

  /// Convenience for TokenStorage, which persists the user as a JSON string.
  String encode() => jsonEncode(toJson());
  static AuthUser decode(String source) =>
      AuthUser.fromJson(jsonDecode(source) as Map<String, dynamic>);
}

/// The `data` payload of a successful register/login: the user plus their JWT.
class AuthResult {
  const AuthResult({required this.user, required this.token});

  final AuthUser user;
  final String token;

  factory AuthResult.fromJson(Map<String, dynamic> json) => AuthResult(
        user: AuthUser.fromJson(json['user'] as Map<String, dynamic>),
        token: json['token'] as String,
      );
}

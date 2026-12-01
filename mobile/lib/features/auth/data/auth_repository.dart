import '../../../core/config/env.dart';
import '../../../core/network/api_client.dart';
import 'auth_models.dart';

/// The only place that knows the auth endpoints and their request bodies.
/// Screens/providers call these methods; they never touch HTTP directly.
class AuthRepository {
  AuthRepository({ApiClient? client}) : _client = client ?? ApiClient();

  final ApiClient _client;

  /// POST /auth/register. Only these three: name, matric number and phone are
  /// added later with [updateProfile]. The backend creates the Transit wallet.
  Future<AuthResult> register({
    required String username,
    required String email,
    required String password,
  }) async {
    final data = await _client.post(ApiRoutes.register, body: {
      'username': username.trim().toLowerCase(),
      'email': email.trim().toLowerCase(),
      'password': password,
    });
    return AuthResult.fromJson(data);
  }

  /// PATCH /users/me. An empty string clears that field.
  Future<AuthUser> updateProfile(
    String token, {
    required String fullName,
    required String matricNo,
    required String phone,
  }) async {
    final data = await _client.patch(ApiRoutes.me, token: token, body: {
      'full_name': fullName.trim(),
      'matric_no': matricNo.trim(),
      'phone': phone.trim(),
    });
    return AuthUser.fromJson(data);
  }

  /// POST /auth/login.
  Future<AuthResult> login({required String email, required String password}) async {
    final data = await _client.post(ApiRoutes.login, body: {
      'email': email.trim().toLowerCase(),
      'password': password,
    });
    return AuthResult.fromJson(data);
  }
}
